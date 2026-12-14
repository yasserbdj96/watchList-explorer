#!/usr/bin/env python3
"""WatchList Explorer manager (stdlib only).
  python manage.py serve    -> admin UI at http://127.0.0.1:8000/admin.html
  python manage.py fix      -> replace broken poster URLs (TMDB)
  python manage.py enrich   -> fill missing runtime/rating/score/trailer/overview
Needs a free TMDB API key: env TMDB_API_KEY or config.json {"tmdb_api_key": "..."}
"""
import json, os, argparse, urllib.request, urllib.parse, urllib.error
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, "data.json")
IMG = "https://image.tmdb.org/t/p/w500"
UA = {"User-Agent": "Mozilla/5.0"}


def api_key():
    k = os.environ.get("TMDB_API_KEY")
    cfg = os.path.join(ROOT, "config.json")
    if not k and os.path.exists(cfg):
        k = json.load(open(cfg, encoding="utf-8")).get("tmdb_api_key")
    if not k:
        raise RuntimeError("TMDB API key missing (env TMDB_API_KEY or config.json)")
    return k


def tmdb(path, **params):
    params["api_key"] = api_key()
    url = "https://api.themoviedb.org/3" + path + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=20) as r:
        return json.load(r)


def kind_of(i):
    return "movie" if "movie" in (i.get("type") or "").lower() else "tv"


def fmt_runtime(m):
    if not m:
        return ""
    h, mm = divmod(int(m), 60)
    return f"{h}h {mm}m" if h else f"{mm}m"


def search(kind, q, year=""):
    p = {"query": q}
    if year:
        p["year" if kind == "movie" else "first_air_date_year"] = year
    out = []
    for r in tmdb(f"/search/{kind}", **p).get("results", [])[:8]:
        out.append({
            "id": r["id"], "kind": kind, "name": r.get("title") or r.get("name"),
            "year": (r.get("release_date") or r.get("first_air_date") or "")[:4],
            "poster_url": IMG + r["poster_path"] if r.get("poster_path") else "",
            "score": round(r.get("vote_average") or 0, 1)})
    return out


def img(p, size):
    return f"https://image.tmdb.org/t/p/{size}{p}" if p else ""


def details(kind, tid):
    extra = "videos,credits,images,external_ids," + ("release_dates" if kind == "movie" else "content_ratings")
    d = tmdb(f"/{kind}/{tid}", append_to_response=extra, include_image_language="en,null")
    crew, coll = [], None
    if kind == "movie":
        cert = ""
        for r in d.get("release_dates", {}).get("results", []):
            if r["iso_3166_1"] == "US":
                cert = next((x["certification"] for x in r["release_dates"] if x.get("certification")), "")
        name, date, rt = d.get("title"), d.get("release_date", ""), d.get("runtime")
        country = (d.get("production_countries") or [{}])[0].get("iso_3166_1", "")
        c = d.get("belongs_to_collection")
        coll = {"id": c["id"], "name": c["name"]} if c else None
        seen = set()
        for p in d.get("credits", {}).get("crew", []):
            if p["job"] in ("Director", "Screenplay", "Writer", "Novel") and (p["name"], p["job"]) not in seen:
                seen.add((p["name"], p["job"]))
                crew.append({"name": p["name"], "job": p["job"]})
        crew = crew[:8]
        imdb = d.get("imdb_id") or ""
    else:
        cert = next((r["rating"] for r in d.get("content_ratings", {}).get("results", [])
                     if r["iso_3166_1"] == "US"), "")
        name, date = d.get("name"), d.get("first_air_date", "")
        rt = (d.get("episode_run_time") or [None])[0]
        country = (d.get("origin_country") or [""])[0]
        crew = [{"name": p["name"], "job": "Creator"} for p in d.get("created_by", [])]
        imdb = d.get("external_ids", {}).get("imdb_id") or ""
    vids = [v for v in d.get("videos", {}).get("results", []) if v["site"] == "YouTube"]
    vids.sort(key=lambda v: (v["type"] != "Trailer", not v.get("official")))
    genres = [g["name"] for g in d.get("genres", [])]
    if "Animation" in genres and d.get("original_language") == "ja":
        genres.append("Anime")
    im = d.get("images", {})
    logos = im.get("logos", [])
    logo = next((l for l in logos if l.get("iso_639_1") == "en"), logos[0] if logos else None)
    poster = img(d.get("poster_path"), "w500")
    titled = next((b["file_path"] for b in im.get("backdrops", []) if b.get("iso_639_1") == "en"), None)
    return {
        "tmdb_id": d["id"], "imdb_id": imdb, "name": name, "year": date[:4], "country": country,
        "type": "movie" if kind == "movie" else "tv", "runtime": fmt_runtime(rt),
        "rating": cert, "score": round(d.get("vote_average") or 0, 1) or "",
        "overview": d.get("overview", ""), "trailer": vids[0]["key"] if vids else "",
        "poster_url": poster, "genres": genres, "collection": coll, "crew": crew,
        "cast": [{"name": p["name"], "role": p.get("character", ""), "photo": img(p.get("profile_path"), "w185")}
                 for p in d.get("credits", {}).get("cast", [])[:15]],
        "images": {
            "logo": img(logo["file_path"], "w500") if logo else "",
            "thumb": img(titled or d.get("backdrop_path"), "w1280"),
            "primary": img(d.get("poster_path"), "w780"),
            "banner": img(d.get("backdrop_path"), "w1280"),
            "posters": [img(p["file_path"], "w500") for p in im.get("posters", [])[:6]],
            "backdrops": [img(b["file_path"], "w1280") for b in im.get("backdrops", [])[:10]]}}


def match(i):
    k = kind_of(i)
    res = search(k, i["name"], i.get("year", "")) or search(k, i["name"])
    return res[0] if res else None


def url_ok(u):
    """True = works, False = broken, None = unknown (network problem)."""
    if not u:
        return False
    try:
        req = urllib.request.Request(u, headers={**UA, "Range": "bytes=0-0"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status in (200, 206)
    except urllib.error.HTTPError as e:
        return False if e.code < 500 else None
    except Exception:
        return None


def items_of(data):
    return data.get("movies", []) + data.get("series", [])


def fix_posters(data):
    items = items_of(data)
    with ThreadPoolExecutor(8) as ex:
        ok = list(ex.map(lambda i: url_ok(i.get("poster_url")), items))
    n = 0
    for i, good in zip(items, ok):
        if good is False:
            try:
                m = match(i)
            except Exception as e:
                print("  !", i["name"], e); continue
            if m and m["poster_url"]:
                i["poster_url"], i["tmdb_id"] = m["poster_url"], m["id"]
                n += 1
                print("  fixed:", i["name"])
            else:
                print("  no poster found:", i["name"])
    return n


def enrich(data):
    n = 0
    for i in items_of(data):
        if all(i.get(k) for k in ("runtime", "rating", "score", "trailer", "overview", "genres", "cast")) \
                and (i.get("images") or {}).get("banner"):
            continue
        try:
            tid = i.get("tmdb_id") or (match(i) or {}).get("id")
            if not tid:
                print("  not found on TMDB:", i["name"])
                continue
            d = details(kind_of(i), tid)
        except Exception as e:
            print("  !", i["name"], e); continue
        for k in ("tmdb_id", "imdb_id", "year", "country", "runtime", "rating", "score", "overview", "trailer", "poster_url", "genres", "cast", "crew", "images", "collection"):
            if not i.get(k) and d.get(k):
                i[k] = d[k]
        old = i.get("images") or {}
        i["images"] = {k: old.get(k) or v for k, v in d["images"].items()}
        n += 1
        print("  enriched:", i["name"])
    return n


def load(path=DATA):
    if not os.path.exists(path):
        return {"movies": [], "series": []}
    return json.load(open(path, encoding="utf-8"))


def save(data, path=DATA):
    if os.path.exists(path):
        os.replace(path, path + ".bak")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=4, ensure_ascii=False)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def reply(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        try:
            if u.path == "/api/search":
                return self.reply(search(q["kind"], q["q"], q.get("year", "")))
            if u.path == "/api/details":
                return self.reply(details(q["kind"], q["id"]))
        except Exception as e:
            return self.reply({"error": str(e)}, 500)
        super().do_GET()

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        try:
            if self.path == "/api/data":
                save(body)
                return self.reply({"ok": 1})
            if self.path in ("/api/fix", "/api/enrich"):
                d = load()
                n = (fix_posters if self.path == "/api/fix" else enrich)(d)
                save(d)
                return self.reply({"changed": n, "data": d})
        except Exception as e:
            return self.reply({"error": str(e)}, 500)
        self.reply({"error": "not found"}, 404)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["serve", "fix", "enrich"])
    ap.add_argument("--data", default=DATA)
    ap.add_argument("--port", type=int, default=8000)
    a = ap.parse_args()
    if a.cmd == "serve":
        print(f"Admin: http://127.0.0.1:{a.port}/admin.html   (viewer: /)")
        ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()
    else:
        d = load(a.data)
        n = (fix_posters if a.cmd == "fix" else enrich)(d)
        save(d, a.data)
        print(f"done, {n} item(s) updated")