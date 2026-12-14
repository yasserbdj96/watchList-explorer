const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const NOPOSTER = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><rect width="100%" height="100%" fill="#222"/><text x="50%" y="50%" fill="#777" font-family="Arial" font-size="22" text-anchor="middle">No poster</text></svg>');
const isMovie = i => /movie/i.test(i.type || "");
const meta = i => [i.year, i.runtime, i.rating, i.score ? "★ " + i.score : ""].filter(Boolean);

let items = [], shown = [], kind = "all";

fetch("data.json?" + Date.now()).then(r => r.json()).then(d => {
  items = [...(d.movies || []), ...(d.series || [])];
  render();
});

function render() {
  const words = $("#q").value.toLowerCase().split(/\s+/).filter(Boolean);
  const cond = $("#cond").value;
  shown = items.filter(i => {
    if (kind !== "all" && (kind === "movie") !== isMovie(i)) return false;
    if (cond !== "all" && i.condition !== cond) return false;
    const hay = [i.name, i.year, i.country, i.condition, i.type].join(" ").toLowerCase();
    return words.every(w => hay.includes(w));
  });
  $("#count").textContent = shown.length + " / " + items.length;
  $("#grid").innerHTML = shown.map((i, n) => `
    <div class="card" data-n="${n}">
      ${i.condition ? `<span class="badge ${esc(i.condition)}">${esc(i.condition)}${i.ep ? " · " + esc(i.ep) : ""}</span>` : ""}
      <img loading="lazy" src="${esc(i.poster_url)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
      <div class="t">${esc(i.name)}<small>${esc(meta(i).join(" · "))}</small></div>
    </div>`).join("");
}

function open(i) {
  $("#box").innerHTML = `
    <img src="${esc(i.poster_url)}" alt="" onerror="this.onerror=null;this.src=NOPOSTER">
    <div class="info">
      <h2>${esc(i.name)}</h2>
      <p class="mut">${esc(meta(i).join("  ·  "))}${i.country ? "  ·  " + esc(i.country) : ""}</p>
      ${i.condition ? `<p><span class="badge static ${esc(i.condition)}">${esc(i.condition)}</span> ${i.ep ? "Episode: <b>" + esc(i.ep) + "</b>" : ""}</p>` : ""}
      <p>${esc(i.overview)}</p>
      <div class="trailer" id="trailer">${i.trailer ? `<button class="pri" id="play">▶ Trailer</button>` : ""}</div>
    </div>`;
  const play = $("#play");
  if (play) play.onclick = () => $("#trailer").innerHTML =
    `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(i.trailer)}?autoplay=1" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`;
  $("#modal").classList.add("open");
}
const close = () => { $("#modal").classList.remove("open"); $("#box").innerHTML = ""; };

$("#grid").onclick = e => { const c = e.target.closest(".card"); if (c) open(shown[c.dataset.n]); };
$("#modal").onclick = e => { if (e.target.id === "modal") close(); };
document.onkeydown = e => { if (e.key === "Escape") close(); };
$("#q").oninput = $("#cond").onchange = render;
$("#kinds").onclick = e => {
  if (!e.target.dataset.k) return;
  kind = e.target.dataset.k;
  document.querySelectorAll("#kinds button").forEach(b => b.classList.toggle("on", b === e.target));
  render();
};
