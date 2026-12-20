/* PatternTo – strona główna: wybór kierunku i liczby stron */
(() => {
'use strict';
const { COUNTRIES, COUNTRIES_EN, KRAJE, coverName, coverColor, price, formatPrice, norm, postmark } = window.PT;
const $ = (s) => document.querySelector(s);
const POPULAR = ['GR', 'HR', 'IT', 'ES', 'PT', 'ME', 'NO'];
const st = { dest: 'GR', pages: 40, lang: 'en', active: -1, matches: [] };

// ── Mapka ────────────────────────────────────────────────────────────────────
// Mapa kontynentu wybranego kraju: Europa (europe.json) albo store/mapa-<af|as|na|sa|oc>.json
const CONT_NAME = { eu: 'Europy', af: 'Afryki', as: 'Azji', na: 'Ameryki Północnej', sa: 'Ameryki Południowej', oc: 'Australii i Oceanii' };
const contOf = (code) => (KRAJE[code] && KRAJE[code][2]) || 'eu';
const mapCache = {};
let mapShown = null;
async function loadMap() {
  const cont = contOf(st.dest);
  if (mapShown === cont) { paintMap(); return; }
  let data = cont === 'eu' ? window.PT_EUROPE : null;
  if (!data) {
    try { data = mapCache[cont] || (mapCache[cont] = await (await fetch(cont === 'eu' ? '/store/europe.json' : `/store/mapa-${cont}.json`)).json()); } catch { return; }
  }
  if (contOf(st.dest) !== cont) return;          // w międzyczasie wybrano inny kontynent
  mapShown = cont;
  const svg = $('#miniMap');
  svg.replaceChildren();
  const ns = 'http://www.w3.org/2000/svg';
  const add = (d, code) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('stroke', '#FAF6F2');
    p.setAttribute('stroke-width', '1');
    p.setAttribute('fill', code ? '#E9D8CF' : '#E9E0DA');
    if (code) p.dataset.code = code;
    svg.append(p);
  };
  data.bg.forEach((d) => add(d));
  Object.entries(data.countries).forEach(([c, d]) => add(d, c));
  // Małe kraje i wyspy (Monako, Malediwy, Karaiby…) – kropka na mapie
  Object.entries(data.points || {}).forEach(([c, [x, y]]) => {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', '7');
    dot.setAttribute('stroke', '#FFFFFF'); dot.setAttribute('stroke-width', '2');
    dot.dataset.code = c; dot.dataset.dot = '1';
    svg.append(dot);
  });
  paintMap();
}
function paintMap() {
  if (mapShown !== contOf(st.dest)) { loadMap(); return; }
  document.querySelectorAll('#miniMap [data-code]').forEach((p) => {
    const on = p.dataset.code === st.dest;
    p.setAttribute('fill', on ? (p.dataset.dot ? '#C47A8E' : '#EBA7B8') : '#E9D8CF');
    if (p.dataset.dot) p.style.display = on ? '' : 'none';
  });
  $('#miniMap').setAttribute('aria-label', `Mapa ${CONT_NAME[mapShown] || 'świata'}, zaznaczony kraj: ${COUNTRIES[st.dest]}`);
}

// ── Wyszukiwarka ─────────────────────────────────────────────────────────────
const input = $('#destInput');
const list = $('#destSuggest');
function showSuggest() {
  const q = norm(input.value.trim());
  if (!q) { hideSuggest(); return; }
  // Szukamy po nazwie polskiej, angielskiej i aliasach (np. „Dubaj” → Emiraty, „Bali” → Indonezja)
  const hay = (k, n) => [n, COUNTRIES_EN[k], ...((KRAJE[k] && KRAJE[k][3]) || [])].map(norm);
  const pos = (k, n) => Math.min(...hay(k, n).map((h) => { const i = h.indexOf(q); return i < 0 ? 999 : i; }));
  st.matches = Object.entries(COUNTRIES)
    .filter(([k, n]) => pos(k, n) < 999)
    .sort((a, b) => pos(a[0], a[1]) - pos(b[0], b[1]) || a[1].localeCompare(b[1], 'pl'))
    .slice(0, 6);
  st.active = st.matches.length ? 0 : -1;
  list.innerHTML = '';
  if (!st.matches.length) {
    list.innerHTML = '<li class="none">Nie mamy jeszcze tego kierunku. Na razie tylko Europa.</li>';
  }
  st.matches.forEach(([code, name], i) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.id = `opt-${code}`;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.tabIndex = -1;
    if (i === st.active) b.classList.add('active');
    b.addEventListener('mousedown', (e) => { e.preventDefault(); pick(code); });
    li.append(b);
    list.append(li);
  });
  list.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
function hideSuggest() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }
function highlight() {
  [...list.querySelectorAll('button')].forEach((b, i) => b.classList.toggle('active', i === st.active));
  input.setAttribute('aria-activedescendant', st.matches[st.active] ? `opt-${st.matches[st.active][0]}` : '');
}
input.addEventListener('input', showSuggest);
input.addEventListener('focus', () => { if (input.value) showSuggest(); });
input.addEventListener('blur', () => setTimeout(hideSuggest, 100));
input.addEventListener('keydown', (e) => {
  if (list.hidden) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); st.active = Math.min(st.matches.length - 1, st.active + 1); highlight(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); st.active = Math.max(0, st.active - 1); highlight(); }
  if (e.key === 'Enter' && st.matches[st.active]) { e.preventDefault(); pick(st.matches[st.active][0]); }
  if (e.key === 'Escape') hideSuggest();
});

function pick(code) {
  if (st.dest !== code) { st.ci = 0; st.place = null; }
  st.dest = code;
  input.value = COUNTRIES[code];
  hideSuggest();
  render();
}

// ── Popularne ────────────────────────────────────────────────────────────────
function renderPopular() {
  const box = $('#popular');
  box.innerHTML = '';
  POPULAR.forEach((code) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = COUNTRIES[code];
    b.setAttribute('aria-pressed', String(st.dest === code));
    b.addEventListener('click', () => pick(code));
    box.append(b);
  });
}

// ── Liczba stron ─────────────────────────────────────────────────────────────
const range = $('#pagesRange');
const setPages = (n) => { st.pages = Math.max(30, Math.min(100, n - (n % 2))); render(); };
range.addEventListener('input', () => setPages(+range.value));
$('#pagesMinus').addEventListener('click', () => setPages(st.pages - 2));
$('#pagesPlus').addEventListener('click', () => setPages(st.pages + 2));

// ── Podgląd albumu ───────────────────────────────────────────────────────────
function render() {
  const name = COUNTRIES[st.dest];
  $('#destName').textContent = name;
  range.value = String(st.pages);
  range.style.setProperty('--fill', `${((st.pages - 30) / 70) * 100}%`);
  $('#pagesNum').textContent = String(st.pages);
  $('#priceTag').textContent = formatPrice(price(st.pages));
  $('#bookTitle').textContent = coverName(st.dest, st.lang);
  document.querySelectorAll('.lang-pick [data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === st.lang)));
  $('#bookYear').textContent = String(new Date().getFullYear());
  $('#bookPages').textContent = `${st.pages} str.`;
  $('#bookCover').style.background = coverColor(st.dest);
  const spine = Math.round(6 + st.pages * 0.16);
  Object.assign($('#bookSpine').style, { left: `-${spine}px`, width: `${spine + 8}px` });
  $('#bookTitle').style.fontSize = coverName(st.dest, st.lang).length > 12 ? '24px' : name.length > 9 ? '30px' : '36px';
  $('#bookLabel').setAttribute('aria-label', `Podgląd albumu: okładka ${name}, ${st.pages} stron`);
  $('#bookCaption').textContent = `Twarda oprawa, ${st.pages} stron. Na okładce nazwa kraju i rok, w środku Twoje zdjęcia w wybranych układach.`;
  $('#startBtn').setAttribute('href', `${window.PT_OFFLINE_SITE ? '/edytor' : '/okladka'}?kraj=${st.dest}&strony=${st.pages}&jezyk=${st.lang}`);
  // Okładka od zera: edytor bez gotowej okładki (jasne tło, kropeczki, nazwa, rok, puste pole na zdjęcie lub grafikę)
  $('#ownBtn').setAttribute('href', `/edytor?kraj=${st.dest}&strony=${st.pages}&jezyk=${st.lang}${st.place?.custom ? `&miasto=${encodeURIComponent(st.place.en)}` : ''}`);
  const year = new Date().getFullYear();
  $('#bookStamp').innerHTML = postmark(name, `PatternTo · ${year}`, { size: 104, rotate: -14, waves: false });
  renderPopular();
  paintMap();
  showReady();
}

// ── Gotowe okładki danego kraju na podglądzie (strzałkami można je przeglądać) ──
const readyCache = {};
const loadReady = (code) => (readyCache[code] = readyCache[code]
  || (window.PT_OFFLINE_SITE ? Promise.resolve([]) : fetch(`/api/gotowe-okladki?kraj=${code}`).then((r) => r.json()).catch(() => [])));
// Miasto/region: przyciski tylko z miastami, dla których są gotowe okładki, plus „Inne…” do wpisania
const placeLabel = (p) => (st.lang === 'pl' ? p.pl || p.en : p.en);
function renderPlaces(list) {
  const box = $('#placeChips');
  box.innerHTML = '';
  const places = [];
  list.forEach((c) => { if (c.place && !places.some((p) => p.en === c.place.en)) places.push(c.place); });
  const chip = (text, pressed, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = text; b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', onClick); box.append(b);
  };
  chip(`Cały kraj – ${COUNTRIES[st.dest]}`, !st.place, () => { st.place = null; st.ci = 0; $('#placeInput').hidden = true; render(); });
  places.forEach((p) => chip(placeLabel(p), st.place?.en === p.en && !st.place.custom, () => { st.place = { ...p }; st.ci = 0; $('#placeInput').hidden = true; render(); }));
  chip(st.place?.custom ? `Inne: ${st.place.en}` : 'Inne…', !!st.place?.custom, () => { const i = $('#placeInput'); i.hidden = false; i.value = st.place?.custom ? st.place.en : ''; i.focus(); });
  // Telefon: zamiast rzędu przycisków jedna lista rozwijana (te same opcje)
  const sel = $('#placeSelect');
  sel.innerHTML = '';
  const opt = (v, t, on) => { const o = document.createElement('option'); o.value = v; o.textContent = t; o.selected = on; sel.append(o); };
  opt('', `Cały kraj – ${COUNTRIES[st.dest]}`, !st.place);
  places.forEach((p, i) => opt(String(i), placeLabel(p), st.place?.en === p.en && !st.place.custom));
  opt('inne', st.place?.custom ? `Inne: ${st.place.en}` : 'Inne miasto lub region…', !!st.place?.custom);
  sel.onchange = () => {
    const v = sel.value, i = $('#placeInput');
    if (v === 'inne') { i.hidden = false; i.value = st.place?.custom ? st.place.en : ''; i.focus(); return; }
    st.place = v === '' ? null : { ...places[Number(v)] }; st.ci = 0; i.hidden = true; render();
  };
}
$('#placeInput').addEventListener('change', (e) => {
  const v = e.target.value.trim().slice(0, 40);
  st.place = v ? { en: v, pl: v, custom: true } : null; st.ci = 0; render();
});

async function showReady() {
  const code = st.dest;
  const all = await loadReady(code);
  if (st.dest !== code) return;
  const listAll = Array.isArray(all) ? all : [];
  renderPlaces(listAll);
  // Wybrane miasto z okładkami -> jego okładki; bez miasta (albo wpisane własne) -> okładki samego kraju
  let list = st.place && !st.place.custom ? listAll.filter((c) => c.place?.en === st.place.en) : listAll.filter((c) => !c.place);
  if (!st.place && !list.length) list = listAll;
  const cover = $('#bookCover'), img = $('#bookImg'), nav = $('#bookNav');
  const n = list.length;
  const placeQ = st.place?.custom ? `&miasto=${encodeURIComponent(st.place.en)}` : '';
  if (st.place) $('#bookTitle').textContent = placeLabel(st.place);
  if (!n || st.place?.custom) {
    // Brak gotowych okładek: podgląd jak „okładka od zera” (jasny róż, kropeczki, rok nad nazwą) i od razu do edytora
    img.hidden = true; nav.hidden = true; cover.classList.remove('has-img', 'titled'); cover.classList.toggle('own-start', !n); $('#bookLabel').classList.remove('mock');
    if (!window.PT_OFFLINE_SITE) $('#startBtn').setAttribute('href', n ? `/okladka?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}${placeQ}` : `/edytor?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}${placeQ}`);
    return;
  }
  st.ci = ((st.ci || 0) % n + n) % n;
  nav.hidden = n < 2;
  $('#coverIdx').textContent = `${st.ci + 1} / ${n}`;
  const c = list[st.ci];
  // Makieta 3D (książka pod kątem, widać grzbiet), a jeśli jej nie ma – płaski podgląd przodu
  const mock = st.lang === 'pl' ? (c.mockupPl || c.mockup) : c.mockup;
  img.src = mock || (st.lang === 'pl' ? (c.urlPl || c.url) : c.url); img.hidden = false;
  $('#bookLabel').classList.toggle('mock', !!mock);
  cover.classList.add('has-img'); cover.classList.remove('own-start');
  cover.classList.toggle('titled', !!c.hasTitle);
  cover.style.background = c.bg || coverColor(code);
  $('#bookLabel').setAttribute('aria-label', `Podgląd albumu: gotowa okładka „${c.name}”, ${c.place ? placeLabel(c.place) + ', ' : ''}${COUNTRIES[code]}, ${st.pages} stron`);
  if (!window.PT_OFFLINE_SITE) $('#startBtn').setAttribute('href', `/edytor?kraj=${code}&strony=${st.pages}&okladka=${encodeURIComponent(c.id)}&jezyk=${st.lang}`);
}
document.querySelectorAll('.lang-pick [data-lang]').forEach((b) => b.addEventListener('click', () => { st.lang = b.dataset.lang; render(); }));
$('#coverPrev').addEventListener('click', () => { st.ci = (st.ci || 0) - 1; showReady(); });
$('#coverNext').addEventListener('click', () => { st.ci = (st.ci || 0) + 1; showReady(); });

$('#finalStamp').innerHTML = postmark('Do zobaczenia', 'w drodze', { size: 118, rotate: 9 });
$('#finalBtn').addEventListener('click', (e) => { e.preventDefault(); input.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); input.focus({ preventScroll: true }); });

window.PTHome = { render };
window.addEventListener('pt:prices', render);
loadMap();
render();
window.PT.updateCartBadge();
})();
