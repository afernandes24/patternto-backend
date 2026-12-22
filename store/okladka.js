/* PatternTo – wybór okładki po wybraniu kraju: gotowe okładki z panelu albo własna */
(() => {
'use strict';
const { COUNTRIES, COLLECTIONS = {}, coverName, coverColor, esc, price, formatPrice } = window.PT;
const q = new URLSearchParams(location.search);
const kraj = (q.get('kraj') || '').toUpperCase();
const strony = parseInt(q.get('strony') || '30', 10) || 30;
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
  const own = `<p class="own-row"><a class="s-btn own-btn" href="${editorUrl()}">Okładka od zera</a></p>`;
  list.sort((a, b) => (a.place ? 1 : 0) - (b.place ? 1 : 0) || String(a.place?.en || '').localeCompare(String(b.place?.en || '')));
  // Nazwy dla klienta: miasto/region po polsku albo kolejny wzór kraju (bez wewnętrznych nazw typu „Grecja 2”, „Lemo”)
  let nr = 0;
  const label = (c) => (c.place ? (c.place.pl || c.place.en) : `${COUNTRIES[kraj] || name} – wzór ${++nr}`);
  const ready = list.map((c) => `<a class="cover-card" href="${editorUrl(c.id)}">
      <span class="cover-img" style="background:${esc(c.bg)}"><img src="${esc(lang === 'pl' ? (c.urlPl || c.url) : c.url)}" alt="" loading="lazy">${c.hasTitle ? '' : `<span class="over-title">${esc(coverName(kraj, lang))}<small>${year}</small></span>`}</span>
      <strong>${esc(label(c))}</strong><span class="small">${c.place ? 'Miasto / region' : 'Cały kraj'}</span>${c.collection && COLLECTIONS[c.collection] ? `<span class="col-badge">Kolekcja ${esc(COLLECTIONS[c.collection].name)}</span>` : ''}</a>`).join('');
  box.innerHTML = `<div class="cover-grid">${ready}</div>${own}
    <p class="small" style="margin-top:18px">${strony} stron · ${formatPrice(price(strony))} · <a href="/">zmień kraj lub liczbę stron</a> · napis na okładce: <strong>${lang === 'pl' ? 'po polsku' : 'po angielsku'}</strong> (<a href="?kraj=${kraj}&strony=${strony}&jezyk=${lang === 'pl' ? 'en' : 'pl'}${miasto ? `&miasto=${encodeURIComponent(miasto)}` : ''}">zmień na ${lang === 'pl' ? 'angielski' : 'polski'}</a>)</p>`;
});
})();
