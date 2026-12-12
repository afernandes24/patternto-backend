/* PatternTo – wybór okładki po wybraniu kraju: gotowe okładki z panelu albo własna */
(() => {
'use strict';
const { COUNTRIES, coverColor, esc, price, formatPrice } = window.PT;
const q = new URLSearchParams(location.search);
const kraj = (q.get('kraj') || '').toUpperCase();
const strony = parseInt(q.get('strony') || '40', 10) || 40;
const box = document.getElementById('coverChoice');
const editorUrl = (id) => `/edytor?kraj=${kraj}&strony=${strony}${id ? `&okladka=${encodeURIComponent(id)}` : ''}`;
if (!COUNTRIES[kraj]) { location.replace('/'); return; }
const name = COUNTRIES[kraj];
document.getElementById('coverTitle').textContent = `Okładka: ${name}`;
document.title = `Okładka – ${name} – PatternTo`;

fetch(`/api/gotowe-okladki?kraj=${kraj}`).then((r) => r.json()).catch(() => []).then((list) => {
  if (!Array.isArray(list) || !list.length) { location.replace(editorUrl()); return; }
  const year = new Date().getFullYear();
  const own = `<a class="cover-card own" href="${editorUrl()}">
      <span class="cover-img" style="background:${coverColor(kraj)}"><span class="own-title">${esc(name)}</span><span class="own-year">${year}</span><span class="own-photo" aria-hidden="true"></span></span>
      <strong>Zaprojektuj własną</strong><span class="small">Kolor, wzór, zdjęcie na środku – wszystko po swojemu.</span></a>`;
  const ready = list.map((c) => `<a class="cover-card" href="${editorUrl(c.id)}">
      <span class="cover-img" style="background:${esc(c.bg)}"><img src="${esc(c.url)}" alt="" loading="lazy">${c.hasTitle ? '' : `<span class="over-title">${esc(name)}<small>${year}</small></span>`}</span>
      <strong>${esc(c.name)}</strong><span class="small">Gotowa okładka – zmienisz ją w edytorze.</span></a>`).join('');
  box.innerHTML = `<div class="cover-grid">${ready}${own}</div>
    <p class="small" style="margin-top:18px">${strony} stron · ${formatPrice(price(strony))} · <a href="/">zmień kraj lub liczbę stron</a></p>`;
});
})();
