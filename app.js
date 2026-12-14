const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const NOPOSTER = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="100%" height="100%" fill="#222"/><text x="50%" y="50%" fill="#777" font-family="Arial" font-size="22" text-anchor="middle">No poster</text></svg>');
const isMovie = i => /movie/i.test(i.type || "");
const genresOf = i => i.genres?.length ? i.genres : (/anim/i.test(i.type || "") ? ["Animation"] : []);
const people = i => [...(i.cast || []), ...(i.crew || [])].map(p => p.name);
const score = i => Number(i.score) || 0;
const meta = i => [i.year, i.runtime, i.rating, score(i) ? "★ " + score(i) : ""].filter(Boolean);
const SCORE_RE = /^(?:>=?|≥)?(\d{1,2}(?:\.\d+)?)\+?$/;   // 8.5  8.5+  >8  >=7.5

let items = [], shown = [], kind = "all", sim = [];

fetch("data.json?" + Date.now()).then(r => r.json()).then(d => {
  items = [...(d.movies || []), ...(d.series || [])];
  const all = [...new Set(items.flatMap(genresOf))].sort();
  $("#genre").innerHTML = '<option value="">Any genre</option>' + all.map(g => `<option>${esc(g)}</option>`).join("");
  render();
});

function render() {
  let min = 0; const words = [];
  $("#q").value.toLowerCase().split(/\s+/).filter(Boolean).forEach(t => {
    const m = t.match(SCORE_RE);
    m ? min = Math.max(min, parseFloat(m[1])) : words.push(t);
  });
  const cond = $("#cond").value, genre = $("#genre").value, sort = $("#sort").value;
  shown = items.filter(i => {
    if (kind !== "all" && (kind === "movie") !== isMovie(i)) return false;
    if (cond !== "all" && i.condition !== cond) return false;
    if (genre && !genresOf(i).includes(genre)) return false;
    if (min && score(i) < min) return false;
    const hay = [i.name, i.year, i.country, i.condition, i.type, i.collection?.name, ...genresOf(i), ...people(i)].join(" ").toLowerCase();
    return words.every(w => hay.includes(w));
  });
  if (sort === "score") shown.sort((a, b) => score(b) - score(a));
  if (sort === "year") shown.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
  if (sort === "name") shown.sort((a, b) => a.name.localeCompare(b.name));
  $("#count").textContent = shown.length + " / " + items.length;
  $("#grid").innerHTML = shown.map((i, n) => `
    <div class="card" data-n="${n}">
      ${i.condition ? `<span class="badge ${esc(i.condition)}">${esc(i.condition)}${i.ep ? " · " + esc(i.ep) : ""}</span>` : ""}
      <img loading="lazy" src="${esc(i.poster_url)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
      <div class="t">${esc(i.name)}<small>${esc(meta(i).join(" · "))}</small></div>
    </div>`).join("");
}

// "More Like This": same collection > same title start (Kingsman...) > shared genres/cast
function similar(i) {
  const g = new Set(genresOf(i)), c = new Set((i.cast || []).map(p => p.name));
  const first = i.name.toLowerCase().split(/[\s:\-]+/)[0];
  return items.filter(o => o !== i).map(o => {
    let s = 0;
    if (i.collection && o.collection && i.collection.id === o.collection.id) s += 100;
    if (first.length > 3 && o.name.toLowerCase().startsWith(first)) s += 50;
    s += genresOf(o).filter(x => g.has(x)).length * 3;
    s += (o.cast || []).filter(p => c.has(p.name)).length * 2;
    return {o, s};
  }).filter(x => x.s >= 6).sort((a, b) => b.s - a.s).slice(0, 12).map(x => x.o);
}

function open(i) {
  const im = i.images || {}, primary = im.primary || i.poster_url;
  // image cards: name + real pixel size of the original file
  const card = (name, u) => u ? `<figure class="ic">
      <div><img class="zoom" loading="lazy" src="${esc(u.replace(/\/t\/p\/w\d+\//, "/t/p/original/"))}" alt="${name}"
        onload="this.closest('.ic').querySelector('small').textContent=this.naturalWidth+' X '+this.naturalHeight"
        onerror="this.closest('.ic').remove()"></div>
      <figcaption>${name}<small></small></figcaption></figure>` : "";
  const main = card("Thumb", im.thumb) + card("Primary", primary) + card("Logo", im.logo);
  const backs = (im.backdrops || []).map(u => card("Backdrop", u)).join("");
  const gallery = (main ? `<h3>Images</h3><div class="imgs">${main}</div>` : "") + (backs ? `<h3>Backdrops</h3><div class="imgs">${backs}</div>` : "");
  const hero = im.banner || im.thumb || im.backdrops?.[0];   // never the poster
  const crew = {};
  (i.crew || []).forEach(p => (crew[p.job] = crew[p.job] || []).push(p.name));
  sim = similar(i);
  const facts = [i.year, i.rating ? `<span class="cert">${esc(i.rating)}</span>` : "", esc(i.runtime), esc(i.country), isMovie(i) ? "Movie" : "TV Series"].filter(Boolean);
  const link = n => `<a data-q="${esc(n)}">${esc(n)}</a>`;
  $("#box").innerHTML = `
    <div class="head">
      <button class="x" data-close aria-label="Close">✕</button>
      <div class="ttl">
        <h2>${esc(i.name)}</h2>
        <ul class="facts">${facts.map(f => `<li>${f}</li>`).join("")}</ul>
      </div>
      ${score(i) ? `<div class="rate"><small>IMDb RATING</small><div><span class="star">★</span><b>${score(i)}</b><span>/10</span></div></div>` : ""}
    </div>
    <div class="media${hero ? "" : " solo"}">
      <img class="poster" src="${esc(primary)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
      ${hero ? `<div class="stage" id="trailer" style="background-image:url('${esc(hero)}')">
        ${im.logo ? `<img class="logo" src="${esc(im.logo)}" alt="" onerror="this.remove()">` : ""}
        ${i.trailer ? `<button class="play" id="play"><i>▶</i><span>Play trailer</span></button>` : ""}
      </div>` : ""}
    </div>
    <div class="body">
      <div class="tags">${genresOf(i).map(g => `<span class="tag" data-g="${esc(g)}">${esc(g)}</span>`).join("")}</div>
      ${i.overview ? `<p class="plot">${esc(i.overview)}</p>` : ""}
      <div class="credits">
        ${Object.entries(crew).map(([j, n]) => `<div class="cr"><b>${esc(j)}${n.length > 1 && !/s$/.test(j) ? "s" : ""}</b><span>${n.map(link).join("")}</span></div>`).join("")}
        ${(i.cast || []).length ? `<div class="cr"><b>Stars</b><span>${i.cast.slice(0, 3).map(p => link(p.name)).join("")}</span></div>` : ""}
        ${i.condition ? `<div class="cr"><b>Status</b><span><em class="badge static ${esc(i.condition)}">${esc(i.condition)}</em>${i.ep ? `<em class="ep">Episode ${esc(i.ep)}</em>` : ""}</span></div>` : ""}
      </div>
      ${i.imdb_id ? `<a class="imdb" href="https://www.imdb.com/title/${esc(i.imdb_id)}" target="_blank" rel="noopener">IMDb</a>` : ""}
    </div>
    ${(i.cast || []).length ? `<section><h3>Top cast</h3><div class="people">${i.cast.map(p => `
      <div class="p" data-q="${esc(p.name)}"><img src="${esc(p.photo)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(p.name)}</b><small>${esc(p.role)}</small></div>`).join("")}</div></section>` : ""}
    ${gallery ? `<section>${gallery}</section>` : ""}
    ${sim.length ? `<section><h3>More like this</h3><div class="similar">${sim.map((o, n) => `
      <div class="mini" data-s="${n}"><img loading="lazy" src="${esc(o.poster_url)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
        <span title="${esc(o.name)}">${esc(o.name)}</span><small>${score(o) ? "★ " + score(o) + " · " : ""}${esc(o.year)}</small></div>`).join("")}</div></section>` : ""}`;
  const play = $("#play");
  if (play) play.onclick = () => { const t = $("#trailer"); t.classList.add("playing"); t.style.backgroundImage = "none"; t.innerHTML =
    `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(i.trailer)}?autoplay=1" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`; };
  $("#modal").classList.add("open");
  document.body.classList.add("lock");
  $("#box").scrollTop = 0;
}
const close = () => { $("#modal").classList.remove("open"); document.body.classList.remove("lock"); $("#box").innerHTML = ""; };

$("#grid").onclick = e => { const c = e.target.closest(".card"); if (c) open(shown[c.dataset.n]); };
$("#box").onclick = e => {
  if (e.target.closest("[data-close]")) return close();
  const q = e.target.closest("[data-q]"), g = e.target.closest("[data-g]"), s = e.target.closest("[data-s]");
  if (e.target.classList.contains("zoom")) { $("#lbimg").src = e.target.src; $("#lb").classList.add("open"); }
  else if (q) { $("#q").value = q.dataset.q; $("#genre").value = ""; close(); render(); }
  else if (g) { $("#genre").value = g.dataset.g; close(); render(); }
  else if (s) open(sim[s.dataset.s]);
};
$("#modal").onclick = e => { if (e.target.id === "modal") close(); };
$("#lb").onclick = () => $("#lb").classList.remove("open");
document.onkeydown = e => { if (e.key === "Escape") $("#lb").classList.contains("open") ? $("#lb").classList.remove("open") : close(); };
$("#q").oninput = $("#cond").onchange = $("#genre").onchange = $("#sort").onchange = render;
$("#kinds").onclick = e => {
  if (!e.target.dataset.k) return;
  kind = e.target.dataset.k;
  document.querySelectorAll("#kinds button").forEach(b => b.classList.toggle("on", b === e.target));
  render();
};