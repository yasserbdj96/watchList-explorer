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
  $("#box").innerHTML = `
    ${hero ? `<div class="hero" style="background-image:url('${esc(hero)}')">
      ${im.logo ? `<img class="logo" src="${esc(im.logo)}" alt="" onerror="this.remove()">` : ""}
    </div>` : ""}
    <div class="main${hero ? "" : " nohero"}">
      <img src="${esc(primary)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
      <div class="info">
        <h2>${esc(i.name)}</h2>
        <p class="mut">${esc(meta(i).join("  ·  "))}${i.country ? "  ·  " + esc(i.country) : ""}
          ${i.imdb_id ? ` · <a href="https://www.imdb.com/title/${esc(i.imdb_id)}" target="_blank" rel="noopener">IMDb</a>` : ""}</p>
        <p>${genresOf(i).map(g => `<span class="tag" data-g="${esc(g)}">${esc(g)}</span>`).join("")}</p>
        ${i.condition ? `<p><span class="badge static ${esc(i.condition)}">${esc(i.condition)}</span> ${i.ep ? "Episode: <b>" + esc(i.ep) + "</b>" : ""}</p>` : ""}
        <p>${esc(i.overview)}</p>
        ${Object.entries(crew).map(([j, n]) => `<p class="mut">${esc(j)}: ${n.map(x => `<a data-q="${esc(x)}">${esc(x)}</a>`).join(", ")}</p>`).join("")}
        <div class="trailer" id="trailer">${i.trailer ? `<button class="pri" id="play">▶ Trailer</button>` : ""}</div>
      </div>
    </div>
    ${(i.cast || []).length ? `<section><h3>Cast</h3><div class="people">${i.cast.map(p => `
      <div class="p" data-q="${esc(p.name)}"><img src="${esc(p.photo)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(p.name)}</b><small>${esc(p.role)}</small></div>`).join("")}</div></section>` : ""}
    ${gallery ? `<section>${gallery}</section>` : ""}
    ${sim.length ? `<section><h3>More Like This</h3><div class="similar">${sim.map((o, n) => `
      <div class="mini" data-s="${n}"><img loading="lazy" src="${esc(o.poster_url)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
        <span title="${esc(o.name)}">${esc(o.name)}</span><small>${esc(o.year)}</small></div>`).join("")}</div></section>` : ""}`;
  const play = $("#play");
  if (play) play.onclick = () => $("#trailer").innerHTML =
    `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(i.trailer)}?autoplay=1" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`;
  $("#modal").classList.add("open");
  $("#box").scrollTop = 0;
}
const close = () => { $("#modal").classList.remove("open"); $("#box").innerHTML = ""; };

$("#grid").onclick = e => { const c = e.target.closest(".card"); if (c) open(shown[c.dataset.n]); };
$("#box").onclick = e => {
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