const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const kindOf = i => /movie/i.test(i.type || "") ? "movie" : "tv";
const FIELDS = [["name","Title"],["year","Year"],["country","Country (US, KR...)"],["runtime","Runtime (1h 56m)"],
  ["rating","Rating (PG-13)"],["score","Score (6.9)"],["genres","Genres (comma separated)"],["ep","Episode (s01e04)"],["trailer","Trailer (YouTube URL or ID)"],["poster_url","Poster URL"]];
$("#fields").innerHTML = FIELDS.map(([k, l]) => `<div><label>${l}</label><input id="f_${k}"></div>`).join("");

let data = [], editing = -1, tmdbId = "", timer, pending = {};

async function api(path, body) {
  const r = await fetch(path, body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
const toast = m => { const t = $("#toast"); t.textContent = m; t.style.display = "block"; clearTimeout(t._t); t._t = setTimeout(() => t.style.display = "none", 2500); };
const split = d => data = [...(d.movies || []), ...(d.series || [])];
const save = async () => { await api("/api/data", {movies: data.filter(i => kindOf(i) === "movie"), series: data.filter(i => kindOf(i) !== "movie")}); toast("Saved"); };
const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => save().catch(e => toast(e.message)), 600); };

fetch("data.json?" + Date.now()).then(r => r.json()).then(d => { split(d); render(); });

function render() {
  const q = $("#q").value.toLowerCase();
  $("#list").innerHTML = data.map((i, n) => ({i, n})).filter(({i}) => (i.name + " " + i.year).toLowerCase().includes(q)).map(({i, n}) => `
    <div class="row" data-n="${n}">
      <img src="${esc(i.poster_url)}" onerror="this.classList.add('bad')" loading="lazy">
      <div class="n">${esc(i.name)}<small>${esc([i.year, kindOf(i) === "movie" ? "Movie" : "Series", i.runtime, i.rating, i.score && "★" + i.score].filter(Boolean).join(" · "))}</small></div>
      ${kindOf(i) === "tv" ? `<input class="ep" data-f="ep" value="${esc(i.ep)}" placeholder="s01e01">` : ""}
      <select data-f="condition">${["", "Watching", "Awaiting", "Stopped", "Finished"].map(c => `<option ${c === (i.condition || "") ? "selected" : ""}>${c}</option>`).join("")}</select>
      <button data-a="edit">Edit</button><button data-a="refresh" title="Re-fetch info from TMDB">↻</button><button data-a="del">✕</button>
    </div>`).join("");
}

$("#list").addEventListener("input", e => {
  const row = e.target.closest(".row"); if (!row || !e.target.dataset.f) return;
  data[row.dataset.n][e.target.dataset.f] = e.target.value; saveSoon();
});
$("#list").addEventListener("click", async e => {
  const a = e.target.dataset.a, row = e.target.closest(".row"); if (!a) return;
  const n = +row.dataset.n, i = data[n];
  if (a === "edit") openDlg(n);
  if (a === "del" && confirm(`Delete "${i.name}"?`)) { data.splice(n, 1); await save(); render(); }
  if (a === "refresh") try {
    let id = i.tmdb_id;
    if (!id) id = (await api(`/api/search?kind=${kindOf(i)}&q=${encodeURIComponent(i.name)}&year=${i.year || ""}`))[0]?.id;
    if (!id) return toast("Not found on TMDB");
    const d = await api(`/api/details?kind=${kindOf(i)}&id=${id}`);
    Object.assign(i, d, {name: i.name, ep: i.ep, condition: i.condition, type: i.type});
    await save(); render(); toast("Updated");
  } catch (err) { toast(err.message); }
});
$("#q").oninput = render;

function fill(d, keepUser) {
  FIELDS.forEach(([k]) => { if (!(keepUser && k === "ep")) $("#f_" + k).value = Array.isArray(d[k]) ? d[k].join(", ") : (d[k] ?? ""); });
  $("#f_overview").value = d.overview ?? "";
  if (d.type) $("#f_type").value = kindOf(d);
  tmdbId = d.tmdb_id || tmdbId;
  pending = {};
  ["cast", "crew", "images", "collection", "imdb_id"].forEach(k => { if (d[k]) pending[k] = d[k]; });
}
function openDlg(n) {
  editing = n; tmdbId = ""; $("#results").innerHTML = ""; $("#s_q").value = "";
  $("#dtitle").textContent = n < 0 ? "Add" : "Edit";
  const i = n < 0 ? {type: "movie"} : data[n];
  fill(i); $("#f_type").value = kindOf(i); $("#f_condition").value = i.condition || ""; tmdbId = i.tmdb_id || "";
  $("#dlg").showModal();
}
$("#add").onclick = () => openDlg(-1);
$("#cancel").onclick = () => $("#dlg").close();

$("#s_go").onclick = async () => {
  try {
    const r = await api(`/api/search?kind=${$("#s_kind").value}&q=${encodeURIComponent($("#s_q").value || $("#f_name").value)}`);
    $("#results").innerHTML = r.map((x, n) => `<div data-n="${n}"><img src="${esc(x.poster_url)}">${esc(x.name)} (${esc(x.year)})</div>`).join("") || "No results";
    $("#results")._r = r;
  } catch (e) { toast(e.message); }
};
$("#results").onclick = async e => {
  const c = e.target.closest("[data-n]"); if (!c) return;
  const x = $("#results")._r[c.dataset.n];
  try { fill(await api(`/api/details?kind=${x.kind}&id=${x.id}`), editing >= 0); } catch (err) { toast(err.message); }
};

$("#form").onsubmit = async () => {
  const item = editing >= 0 ? data[editing] : {};
  FIELDS.forEach(([k]) => item[k] = $("#f_" + k).value.trim());
  item.genres = $("#f_genres").value.split(",").map(x => x.trim()).filter(Boolean);
  item.score = parseFloat(item.score) || "";
  Object.assign(item, pending);
  const m = item.trailer.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/); if (m) item.trailer = m[1];
  item.overview = $("#f_overview").value.trim(); item.condition = $("#f_condition").value;
  if (editing < 0 || !item.type || kindOf(item) !== $("#f_type").value) item.type = $("#f_type").value;
  if (tmdbId) item.tmdb_id = tmdbId;
  if (editing < 0) data.unshift(item);
  await save().catch(e => toast(e.message)); render();
};

async function bulk(path, btn) {
  btn.disabled = true; toast("Working... (can take a while)");
  try { await save(); const r = await api(path, {}); split(r.data); render(); toast(`${r.changed} item(s) updated`); }
  catch (e) { toast(e.message); }
  btn.disabled = false;
}
$("#fix").onclick = e => bulk("/api/fix", e.target);
$("#enrich").onclick = e => bulk("/api/enrich", e.target);