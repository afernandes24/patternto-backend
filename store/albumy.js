/* PatternTo – strona „Albumy”: wszystkie gotowe okładki (makiety 3D), szukajka, sortowanie, wybór liczby stron */
(() => {
'use strict';
const { COUNTRIES, COUNTRIES_EN, coverName, esc, price, formatPrice, norm } = window.PT;
const $ = (s) => document.querySelector(s);
const st = { q: '', kind: 'all', sort: 'az', lang: 'en', list: [], pick: null, pages: 40 };
try { const s = JSON.parse(localStorage.getItem('pt-albumy') || '{}'); if (s.lang === 'pl') st.lang = 'pl'; if (s.pages) st.pages = s.pages; } catch {}
const keep = () => { try { localStorage.setItem('pt-albumy', JSON.stringify({ lang: st.lang, pages: st.pages })); } catch {} };
const fold = (s) => (norm ? norm(s) : String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l'));

// Nazwa na karcie: miasto/region albo kraj, w wybranym języku napisu
const title = (c) => (c.place ? (st.lang === 'pl' ? c.place.pl || c.place.en : c.place.en) : coverName(c.country, st.lang));
const sub = (c) => (c.place ? `${st.lang === 'pl' ? COUNTRIES[c.country] : COUNTRIES_EN[c.country]}` : 'Cały kraj');
// Lekka makieta do siatki (WEBP ok. 560 px z serwera), duża w okienku wyboru
const VIEW = new URLSearchParams(location.search).get('widok') === '3d' ? '3d' : 'prosto';
const mock = (c, big) => {
  const full = VIEW === 'prosto' && c.flat ? (st.lang === 'pl' ? c.flatPl || c.flat : c.flat) : (st.lang === 'pl' ? (c.mockupPl || c.mockup) : c.mockup);
  if (!full) return st.lang === 'pl' ? (c.urlPl || c.url) : c.url;
  return big ? full : full.replace('/assets/gotowe-okladki/', '/assets/min/gotowe-okladki/g/');
};

function render() {
  const q = fold(st.q.trim());
  let list = st.list.filter((c) => (st.kind === 'all' || (st.kind === 'city' ? !!c.place : !c.place)));
  if (q) list = list.filter((c) => c._search.includes(q));
  const by = (c) => fold(title(c));
  if (st.sort === 'az') list.sort((a, b) => by(a).localeCompare(by(b), 'pl') || a._i - b._i);
  if (st.sort === 'za') list.sort((a, b) => by(b).localeCompare(by(a), 'pl') || a._i - b._i);
  if (st.sort === 'new') list.sort((a, b) => b._i - a._i);
  $('#albumsCount').textContent = `${list.length} ${list.length === 1 ? 'okładka' : list.length % 10 >= 2 && list.length % 10 <= 4 && (list.length % 100 < 10 || list.length % 100 >= 20) ? 'okładki' : 'okładek'} · każda od ${formatPrice(price(30))}`;
  const own = !q && st.kind !== 'city' ? `
    <button type="button" class="album-card" data-id="__own">
      <span class="album-img own-blank-wrap"><span class="own-blank"><span class="own-year">${new Date().getFullYear()}</span><span class="own-title">Twoja okładka</span><span class="own-plus" aria-hidden="true">+</span></span></span>
      <strong>Od zera</strong>
      <span class="small">Zaprojektuj po swojemu</span>
    </button>` : '';
  $('#albumsGrid').innerHTML = list.length || own ? own + list.map((c) => `
    <button type="button" class="album-card" data-id="${esc(c.id)}">
      <span class="album-img"><img src="${esc(mock(c))}" alt="" loading="lazy" decoding="async"></span>
      <strong>${esc(title(c))}</strong>
      <span class="small">${esc(sub(c))}</span>
    </button>`).join('') : `<p class="small">Nic nie znaleźliśmy dla „${esc(st.q)}”. Spróbuj nazwy kraju albo <a href="/">zaprojektuj własną okładkę</a>.</p>`;
  document.querySelectorAll('#albumsKind [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === st.kind)));
  document.querySelectorAll('#albumsLang [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === st.lang)));
}

function renderPick() {
  const c = st.pick; if (!c) return;
  const own = c.id === '__own';
  $('#pickCountryRow').hidden = !own;
  $('#pickImg').hidden = own;
  $('#albumPick').classList.toggle('is-own', own);
  if (own) {
    const code = $('#pickCountry').value;
    $('#pickTitle').textContent = 'Okładka od zera';
    $('#pickKind').textContent = 'Jasne tło, wzór, nazwa kraju, rok i grafika na start – wszystko zmienisz w edytorze.';
    const r = $('#pickPages'); r.value = String(st.pages); r.style.setProperty('--fill', `${((st.pages - 30) / 70) * 100}%`);
    $('#pickPagesNum').textContent = String(st.pages); $('#pickPrice').textContent = formatPrice(price(st.pages));
    $('#pickStart').href = `/edytor?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}`;
    return;
  }
  $('#pickImg').src = mock(c, true);
  $('#pickTitle').textContent = title(c);
  $('#pickKind').textContent = c.place ? `Miasto / region · ${COUNTRIES[c.country]}` : 'Okładka kraju';
  const r = $('#pickPages'); r.value = String(st.pages);
  r.style.setProperty('--fill', `${((st.pages - 30) / 70) * 100}%`);
  $('#pickPagesNum').textContent = String(st.pages);
  $('#pickPrice').textContent = formatPrice(price(st.pages));
  $('#pickStart').href = `/edytor?kraj=${c.country}&strony=${st.pages}&okladka=${encodeURIComponent(c.id)}&jezyk=${st.lang}`;
}

$('#albumsGrid').addEventListener('click', (e) => {
  const b = e.target.closest('.album-card'); if (!b) return;
  st.pick = b.dataset.id === '__own' ? { id: '__own' } : st.list.find((c) => c.id === b.dataset.id); renderPick();
  $('#albumPick').showModal();
});
$('#albumPick').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
// Lista krajów do okładki od zera (po polsku, alfabetycznie)
$('#pickCountry').innerHTML = Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1], 'pl')).map(([k, v]) => `<option value="${k}"${k === 'GR' ? ' selected' : ''}>${esc(v)}</option>`).join('');
$('#pickCountry').addEventListener('change', renderPick);
$('#pickPages').addEventListener('input', (e) => { st.pages = parseInt(e.target.value, 10); keep(); renderPick(); });
$('#albumsQ').addEventListener('input', (e) => { st.q = e.target.value; render(); });
$('#albumsSort').addEventListener('change', (e) => { st.sort = e.target.value; render(); });
document.querySelectorAll('#albumsKind [data-kind]').forEach((b) => b.addEventListener('click', () => { st.kind = b.dataset.kind; render(); }));
document.querySelectorAll('#albumsLang [data-lang]').forEach((b) => b.addEventListener('click', () => { st.lang = b.dataset.lang; keep(); render(); }));
window.addEventListener('pt:prices', () => { render(); renderPick(); });

// ?q=… w adresie (np. link z innej strony) od razu filtruje
const q0 = new URLSearchParams(location.search).get('q');
if (q0) { st.q = q0; $('#albumsQ').value = q0; }

fetch('/api/gotowe-okladki?lekko=1').then((r) => r.json()).catch(() => []).then((list) => {
  st.list = (Array.isArray(list) ? list : []).filter((c) => COUNTRIES[c.country]).map((c, i) => ({
    ...c, _i: i,
    _search: fold([COUNTRIES[c.country], COUNTRIES_EN[c.country], c.place?.en, c.place?.pl, c.name].filter(Boolean).join(' ')),
  }));
  render();
});
})();
