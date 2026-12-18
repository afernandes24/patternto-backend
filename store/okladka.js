/* PatternTo – wybór okładki po wybraniu kraju: gotowe okładki z panelu albo własna */
(() => {
'use strict';
const { COUNTRIES, coverName, coverColor, esc, price, formatPrice } = window.PT;
const q = new URLSearchParams(location.search);
const kraj = (q.get('kraj') || '').toUpperCase();
const strony = parseInt(q.get('strony') || '40', 10) || 40;
const box = document.getElementById('coverChoice');
const lang = q.get('jezyk') === 'pl' ? 'pl' : 'en';
const miasto = (q.get('miasto') || '').trim().slice(0, 40);
const editorUrl = (id) => `/edytor?kraj=${kraj}&strony=${strony}&jezyk=${lang}${miasto ? `&miasto=${encodeURIComponent(miasto)}` : ''}${id ? `&okladka=${encodeURIComponent(id)}` : ''}`;
const placeLabel = (p) => (lang === 'pl' ? p.pl || p.en : p.en);
if (!COUNTRIES[kraj]) { location.replace('/'); return; }
const name = COUNTRIES[kraj];
document.getElementById('coverTitle').textContent = `Okładka: ${name}`;
document.title = `Okładka – ${name} – PatternTo`;

fetch(`/api/gotowe-okladki?kraj=${kraj}`).then((r) => r.json()).catch(() => []).then((list) => {
  if (!Array.isArray(list) || !list.length) { location.replace(editorUrl()); return; }
  const year = new Date().getFullYear();
  const own = `<a class="cover-card own" href="${editorUrl()}">
      <span class="cover-img" style="background:${coverColor(kraj)}"><span class="own-title">${esc(miasto || coverName(kraj, lang))}</span><span class="own-year">${year}</span><span class="own-photo" aria-hidden="true"></span></span>
      <strong>Zaprojektuj własną</strong><span class="small">Kolor, wzór, zdjęcie na środku – wszystko po swojemu.</span></a>`;
  list.sort((a, b) => (a.place ? 1 : 0) - (b.place ? 1 : 0) || String(a.place?.en || '').localeCompare(String(b.place?.en || '')));
  const ready = list.map((c) => `<a class="cover-card" href="${editorUrl(c.id)}">
      <span class="cover-img" style="background:${esc(c.bg)}"><img src="${esc(lang === 'pl' ? (c.urlPl || c.url) : c.url)}" alt="" loading="lazy">${c.hasTitle ? '' : `<span class="over-title">${esc(coverName(kraj, lang))}<small>${year}</small></span>`}</span>
      <strong>${esc(c.place ? placeLabel(c.place) : c.name)}</strong><span class="small">${c.place ? `Okładka miasta / regionu (${esc(c.name)})` : 'Gotowa okładka'} – zmienisz ją w edytorze.</span></a>`).join('');
  box.innerHTML = `<div class="cover-grid">${ready}${own}</div>
    <p class="small" style="margin-top:18px">${strony} stron · ${formatPrice(price(strony))} · <a href="/">zmień kraj lub liczbę stron</a> · napis na okładce: <strong>${lang === 'pl' ? 'po polsku' : 'po angielsku'}</strong> (<a href="?kraj=${kraj}&strony=${strony}&jezyk=${lang === 'pl' ? 'en' : 'pl'}${miasto ? `&miasto=${encodeURIComponent(miasto)}` : ''}">zmień na ${lang === 'pl' ? 'angielski' : 'polski'}</a>)</p>`;
});
})();
