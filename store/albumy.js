/* PatternTo – strona „Albumy”: wszystkie gotowe okładki (makiety 3D), szukajka, sortowanie, wybór liczby stron */
(() => {
'use strict';
const { COLLECTIONS = {}, COUNTRIES, COUNTRIES_EN, coverName, esc, price, formatPrice, norm } = window.PT;
const $ = (s) => document.querySelector(s);
// Ta sama strona służy też jako „Kolekcje” (/kolekcje): kafelki kolekcji, a po wyborze okładki z tej serii
const KOL = document.body.dataset.mode === 'kolekcje';
if (!KOL && new URLSearchParams(location.search).get('kolekcja')) location.replace(`/kolekcje${location.search}`);
const st = { col: '', q: '', kind: 'all', sort: 'az', lang: 'pl', list: [], pick: null, pages: 30 };
try { const s = JSON.parse(localStorage.getItem('pt-albumy') || '{}'); if (s.lang === 'en' && s.langPicked) st.lang = 'en'; if (s.pages) st.pages = s.pages; } catch {}
const keep = () => { try { localStorage.setItem('pt-albumy', JSON.stringify({ lang: st.lang, langPicked: true, pages: st.pages })); } catch {} };
const fold = (s) => (norm ? norm(s) : String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l'));

// Nazwa na karcie: miasto/region albo kraj – zawsze po polsku (język napisu na okładce widać na samej okładce)
const title = (c) => (c.place ? c.place.pl || c.place.en : COUNTRIES[c.country] || coverName(c.country, 'pl'));
const sub = (c) => (c.place ? COUNTRIES[c.country] : '');
// Lekka makieta do siatki (WEBP ok. 560 px z serwera), duża w okienku wyboru
const VIEW = new URLSearchParams(location.search).get('widok') === '3d' ? '3d' : 'prosto';
const mock = (c, big) => {
  const full = VIEW === 'prosto' && c.flat ? (st.lang === 'pl' ? c.flatPl || c.flat : c.flat) : (st.lang === 'pl' ? (c.mockupPl || c.mockup) : c.mockup);
  if (!full) return st.lang === 'pl' ? (c.urlPl || c.url) : c.url;
  return big ? full : full.replace('/assets/gotowe-okladki/', '/assets/min/gotowe-okladki/g/');
};

function render() {
  const q = fold(st.q.trim());
  let list = st.list.filter((c) => (c.country !== 'ZZ' || st.col) && (st.kind === 'all' || (st.kind === 'city' ? !!c.place : !c.place)) && (!st.col || c.collection === st.col));
  if (q) list = list.filter((c) => c._search.includes(q));
  const by = (c) => fold(title(c));
  if (st.sort === 'az') list.sort((a, b) => by(a).localeCompare(by(b), 'pl') || a._i - b._i);
  if (st.sort === 'za') list.sort((a, b) => by(b).localeCompare(by(a), 'pl') || a._i - b._i);
  if (st.sort === 'new') list.sort((a, b) => b._i - a._i);
  $('#albumsCount').textContent = `${list.length} ${list.length === 1 ? 'okładka' : list.length % 10 >= 2 && list.length % 10 <= 4 && (list.length % 100 < 10 || list.length % 100 >= 20) ? 'okładki' : 'okładek'} · każda od ${formatPrice(price(30))}`;
  $('#albumsGrid').innerHTML = list.length ? list.map((c) => `
    <button type="button" class="album-card" data-id="${esc(c.id)}">
      <span class="album-img"><img src="${esc(mock(c))}" alt="" loading="lazy" decoding="async"></span>
      <strong>${esc(title(c))}</strong>
      ${sub(c) ? `<span class="small">${esc(sub(c))}</span>` : ""}
      ${c.collection && COLLECTIONS[c.collection] ? `<span class="col-badge">Kolekcja ${esc(COLLECTIONS[c.collection].name)}</span>` : ''}
    </button>`).join('') : `<p class="small">Nic nie znaleźliśmy dla „${esc(st.q)}”. Spróbuj nazwy kraju albo <a href="/">zaprojektuj własną okładkę</a>.</p>`;
  document.querySelectorAll('#albumsKind [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === st.kind)));
  renderCollections();
  if (KOL) { const show = !!st.col; document.querySelector('.albums-bar').hidden = !show; $('#albumsGrid').hidden = !show; }
  document.querySelectorAll('#albumsLang [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === st.lang)));
}

// Kafelki kolekcji nad listą: nazwa, opis, liczba okładek i trzy okładki obok siebie
function renderCollections() {
  if (!KOL) { $('#collections').hidden = true; return; }
  const groups = Object.keys(COLLECTIONS).map((k) => [k, st.list.filter((c) => c.collection === k)]).filter(([, l]) => l.length);
  $('#collections').hidden = !groups.length;
  $('#colRow').innerHTML = groups.map(([k, l]) => `
    <button type="button" class="col-card" data-col="${k}" aria-pressed="${st.col === k}">
      <span class="col-imgs">${l.slice(0, 3).map((c) => `<img src="${esc((st.lang === 'pl' ? c.urlPl || c.url : c.url).replace('/assets/gotowe-okladki/', '/assets/min/gotowe-okladki/s/'))}" alt="" loading="lazy" decoding="async">`).join('')}</span>
      <strong>${esc(COLLECTIONS[k].name)}</strong>
      <span class="small">${l.length} ${l.length < 5 ? 'okładki' : 'okładek'}</span>
    </button>`).join('');
  const b = $('#colBanner');
  b.hidden = !st.col;
  if (st.col) b.innerHTML = `<span>Kolekcja <strong>${esc(COLLECTIONS[st.col].name)}</strong></span><span class="small">2 albumy z tej kolekcji −10%, 3 i więcej −15%</span><button type="button" class="s-btn" id="colAll">Wszystkie kolekcje</button>`;
}
function setCol(k) {
  st.col = st.col === k ? '' : k;
  const u = new URL(location.href); if (st.col) u.searchParams.set('kolekcja', st.col); else u.searchParams.delete('kolekcja');
  history.replaceState(null, '', u);
  render();
  if (st.col) $('#colBanner').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
$('#colRow').addEventListener('click', (e) => { const b = e.target.closest('[data-col]'); if (b) setCol(b.dataset.col); });
$('#colBanner').addEventListener('click', (e) => { if (e.target.closest('#colAll')) setCol(st.col); });

function renderPick() {
  const c = st.pick; if (!c) return;
  const own = c.id === '__own';
  $('#pickCountryRow').hidden = !own;
  $('#pickPlaceRow').hidden = !own;
  $('#pickImg').hidden = own;
  $('#albumPick').classList.toggle('is-own', own);
  if (own) {
    const code = $('#pickCountry').value;
    $('#pickTitle').textContent = 'Okładka od zera';
    $('#pickKind').textContent = ''; $('#pickKind').hidden = true; $('#pickInfo').hidden = true;
    const r = $('#pickPages'); r.value = String(st.pages); r.style.setProperty('--fill', `${((st.pages - 30) / 70) * 100}%`);
    $('#pickPagesNum').textContent = String(st.pages); $('#pickPrice').textContent = formatPrice(price(st.pages));
    const place = $('#pickPlace').value.trim().slice(0, 40);
    $('#pickStart').href = `/edytor?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}${place ? `&miasto=${encodeURIComponent(place)}` : ''}`;
    return;
  }
  $('#pickKind').hidden = false; $('#pickInfo').hidden = false;
  $('#pickImg').src = mock(c, true);
  $('#pickTitle').textContent = title(c);
  $('#pickKind').textContent = c.country === 'ZZ' ? 'Święta i okazje' : c.place ? `Miasto / region · ${COUNTRIES[c.country]}` : 'Okładka kraju';
  const col = c.collection && COLLECTIONS[c.collection];
  $('#pickCol').hidden = !col;
  if (col) { $('#pickCol').textContent = `Kolekcja ${col.name} – 2 albumy −10%, 3 −15% · zobacz serię`; $('#pickCol').dataset.col = c.collection; }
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
$('#ownStart').addEventListener('click', () => { st.pick = { id: '__own' }; renderPick(); $('#albumPick').showModal(); });
$('#albumPick').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#pickCol').addEventListener('click', (e) => { if (!KOL) { location.href = `/kolekcje?kolekcja=${encodeURIComponent(e.currentTarget.dataset.col)}`; return; } $('#albumPick').close(); st.col = ''; setCol(e.currentTarget.dataset.col); });
// Lista krajów do okładki od zera (po polsku, alfabetycznie)
$('#pickCountry').innerHTML = Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1], 'pl')).map(([k, v]) => `<option value="${k}"${k === 'GR' ? ' selected' : ''}>${esc(v)}</option>`).join('');
$('#pickCountry').addEventListener('change', renderPick);
$('#pickPlace').addEventListener('input', renderPick);
$('#pickPages').addEventListener('input', (e) => { st.pages = parseInt(e.target.value, 10); keep(); renderPick(); });
$('#albumsQ').addEventListener('input', (e) => { st.q = e.target.value; render(); });
$('#albumsSort').addEventListener('change', (e) => { st.sort = e.target.value; render(); });
document.querySelectorAll('#albumsKind [data-kind]').forEach((b) => b.addEventListener('click', () => { st.kind = b.dataset.kind; render(); }));
document.querySelectorAll('#albumsLang [data-lang]').forEach((b) => b.addEventListener('click', () => { st.lang = b.dataset.lang; keep(); render(); }));
window.addEventListener('pt:prices', () => { render(); renderPick(); });

// ?q=… w adresie (np. link z innej strony) od razu filtruje
const q0 = new URLSearchParams(location.search).get('q');
const col0 = new URLSearchParams(location.search).get('kolekcja');
if (col0 && COLLECTIONS[col0]) st.col = col0;
if (q0) { st.q = q0; $('#albumsQ').value = q0; }

fetch('/api/gotowe-okladki?lekko=1').then((r) => r.json()).catch(() => []).then((list) => {
  st.list = (Array.isArray(list) ? list : []).filter((c) => COUNTRIES[c.country] || (c.country === 'ZZ' && c.collection)).map((c, i) => ({
    ...c, _i: i,
    _search: fold([COUNTRIES[c.country], COUNTRIES_EN[c.country], c.place?.en, c.place?.pl, c.name].filter(Boolean).join(' ')),
  }));
  render();
});
// Lista linków do stron kierunków (/album/…) – dla Google i do szybkiego przejścia
if (!KOL) fetch('/api/kierunki').then((r) => r.json()).then((l) => {
  const top = l.filter((d) => !d.parent).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  if (!top.length) return;
  document.querySelector('#destList p').innerHTML = top.map((d) => `<a href="/album/${esc(d.slug)}">${esc(d.name)}</a>`).join('');
  $('#destList').hidden = false;
}).catch(() => {});
})();
