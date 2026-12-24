/* PatternTo – strona główna: wybór kierunku i liczby stron */
(() => {
'use strict';
const { COUNTRIES, COUNTRIES_EN, KRAJE, coverName, coverColor, price, formatPrice, norm, postmark } = window.PT;
const $ = (s) => document.querySelector(s);
const POPULAR = ['GR', 'HR', 'IT', 'ES', 'PT', 'ME', 'NO'];
const st = { dest: 'GR', pages: 30, lang: 'en', active: -1, matches: [] };

// ── Mapka ────────────────────────────────────────────────────────────────────
// Bez miasta: mapa kontynentu wybranego kraju (Europa = europe.json, reszta = store/mapa-<af|as|na|sa|oc>.json).
//   Mały kraj (wyspa na Karaibach, Malta…) → przybliżamy mapę kontynentu wokół niego.
//   Duży kraj, którego mapa kontynentu nie obejmuje (Rosja, Białoruś) → mapa samego kraju.
// Z miastem / regionem: mapa kraju (store/mapy/<KOD>.json) i kropka na mieście albo zaznaczony region.
const CONT_NAME = { eu: 'Europy', af: 'Afryki', as: 'Azji', na: 'Ameryki Północnej', sa: 'Ameryki Południowej', oc: 'Australii i Oceanii' };
const contOf = (code) => (KRAJE[code] && KRAJE[code][2]) || 'eu';
const ns = 'http://www.w3.org/2000/svg';
const W = 700, H = 600;
const mapCache = {}, countryCache = {}, placeCache = {};
let mapShown = null;                              // 'eu' | 'af' … albo 'kraj:GR'
let bigDots = null;
const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const loadBig = () => bigDots || (bigDots = getJson('/store/mapy/duze.json').then((l) => l || []));
const loadCountry = (code) => countryCache[code] || (countryCache[code] = getJson(`/store/mapy/${code}.json`));
const loadPlace = (code, q) => {
  const key = `${code}|${q.toLowerCase()}`;
  return placeCache[key] || (placeCache[key] = window.PT_OFFLINE_SITE ? Promise.resolve(null)
    : getJson(`/api/miejsce?kraj=${code}&q=${encodeURIComponent(q)}`).then((v) => (v && !v.none && Number.isFinite(v.lat) ? v : null)));
};
const svgEl = (tag, attrs) => { const e = document.createElementNS(ns, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
const pathEl = (d, fill, extra = {}) => svgEl('path', { d, fill, stroke: '#FAF6F2', 'stroke-width': '1', 'vector-effect': 'non-scaling-stroke', ...extra });

// Płynne przejście widoku (viewBox) – bez animacji, gdy ktoś ma wyłączony ruch
let vb = [0, 0, W, H], vbAnim = 0;
function setView(target, onFrame) {
  const svg = $('#miniMap');
  cancelAnimationFrame(vbAnim);
  const from = vb.slice();
  const apply = (v) => { vb = v; svg.setAttribute('viewBox', v.map((n) => Math.round(n * 10) / 10).join(' ')); onFrame && onFrame(v); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from.every((n, i) => Math.abs(n - target[i]) < 0.5)) { apply(target); return; }
  const t0 = performance.now(), dur = 550;
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
    apply(from.map((n, i) => n + (target[i] - n) * e));
    if (t < 1) vbAnim = requestAnimationFrame(step);
  };
  vbAnim = requestAnimationFrame(step);
}
// Część mapki, której nie zasłania książka (ułamki szerokości/wysokości) – liczona z układu strony
function visibleRegion() {
  const m = $('#miniMap').getBoundingClientRect(), c = document.querySelector('#bookLabel .cover-wrap')?.getBoundingClientRect();
  if (!m.width || !c || c.left > m.right || c.top > m.bottom - m.height * 0.25) return { x: 0.05, y: 0.06, w: 0.9, h: 0.86 };
  const right = Math.max(0.45, (c.left - m.left) / m.width - 0.06);
  return { x: 0.05, y: 0.06, w: right - 0.05, h: 0.86 };
}
// Widok, w którym prostokąt b leży w widocznej części mapki (min. szerokość widoku minW, w granicach lim)
function fitVisible(b, minW, lim) {
  const r = visibleRegion();
  let w = Math.max(minW, b.w / r.w, (b.h / r.h) * W / H);
  if (lim && w > lim.w) w = lim.w;
  const h = w * H / W;
  let x = b.x + b.w / 2 - (r.x + r.w / 2) * w, y = b.y + b.h / 2 - (r.y + r.h / 2) * h;
  if (lim) {
    x = Math.min(Math.max(x, lim.x), lim.x + lim.w - w);
    y = Math.min(Math.max(y, lim.y), lim.y + Math.max(lim.h, h) - h);
  }
  return [x, y, w, h];
}
const inVisible = (b) => { const r = visibleRegion(); return b.x >= r.x * W && b.y >= r.y * H && b.x + b.w <= (r.x + r.w) * W && b.y + b.h <= (r.y + r.h) * H; };
// Kropki: stały rozmiar na ekranie niezależnie od przybliżenia
const sizeDots = (v) => document.querySelectorAll('#miniMap circle[data-r]').forEach((c) => c.setAttribute('r', String(+c.dataset.r * v[2] / W)));

async function loadMap() {
  const cont = contOf(st.dest);
  if (mapShown === cont) { paintMap(); return; }
  let data = cont === 'eu' ? window.PT_EUROPE : null;
  if (!data) data = mapCache[cont] || (mapCache[cont] = await getJson(cont === 'eu' ? '/store/europe.json' : `/store/mapa-${cont}.json`));
  if (!data || contOf(st.dest) !== cont || mapMode() !== 'cont') return;   // w międzyczasie zmieniono wybór
  mapShown = cont;
  const svg = $('#miniMap');
  svg.replaceChildren();
  data.bg.forEach((d) => svg.append(pathEl(d, '#E9E0DA')));
  Object.entries(data.countries).forEach(([c, d]) => { const p = pathEl(d, '#E9D8CF'); p.dataset.code = c; svg.append(p); });
  // Małe kraje i wyspy (Monako, Malediwy, Karaiby…) – kropka na mapie
  Object.entries(data.points || {}).forEach(([c, [x, y]]) => {
    const dot = svgEl('circle', { cx: x, cy: y, r: '7', stroke: '#FFFFFF', 'stroke-width': '2', 'vector-effect': 'non-scaling-stroke' });
    dot.dataset.code = c; dot.dataset.dot = '1'; dot.dataset.r = '13';
    svg.append(dot);
  });
  paintMap();
}

// Który widok: 'cont' (kontynent) albo 'kraj' (mapa samego kraju)
let bigList = [];
loadBig().then((l) => { bigList = l; if (l.includes(st.dest)) paintMap(); });
const placeQuery = () => (st.place ? (st.place.custom ? st.place.en : st.place.en || st.place.pl) : '');
const noCountryMap = new Set();
const mapMode = () => ((st.place || bigList.includes(st.dest)) && !noCountryMap.has(st.dest) ? 'kraj' : 'cont');

let mapSeq = 0;
function paintMap() {
  const seq = ++mapSeq;
  if (mapMode() === 'kraj') { paintCountry(seq); return; }
  if (mapShown !== contOf(st.dest)) { loadMap(); return; }
  let target = null;
  document.querySelectorAll('#miniMap [data-code]').forEach((p) => {
    const on = p.dataset.code === st.dest;
    p.setAttribute('fill', on ? (p.dataset.dot ? '#C47A8E' : '#EBA7B8') : '#E9D8CF');
    if (p.dataset.dot) p.style.display = on ? '' : 'none';
    if (on && (!target || p.dataset.dot)) target = p;
  });
  // Za mały, żeby go zobaczyć → przybliżamy okolicę (np. Karaiby, Malta)
  // Kraj mały (wyspa, Malta) albo zasłonięty książką → przybliżamy/przesuwamy mapę, żeby był widoczny
  let view = [0, 0, W, H];
  if (target) {
    const bb = target.getBBox(), box = { x: bb.x - 6, y: bb.y - 6, w: bb.width + 12, h: bb.height + 12 };
    const small = !!target.dataset.dot || (bb.width < 40 && bb.height < 40);
    if (small) {
      target.setAttribute('fill', '#C47A8E');            // mała wyspa – mocniejszy kolor, żeby rzucała się w oczy
      view = fitVisible(box, 180, { x: -W * 0.25, y: -H * 0.25, w: W * 1.5, h: H * 1.5 });   // morze za krawędzią mapy też może być w kadrze
    }
    else if (!inVisible(box)) view = fitVisible(box, 340, { x: 0, y: 0, w: W, h: H });
  }
  setView(view, sizeDots);
  $('#miniMap').setAttribute('aria-label', `Mapa ${CONT_NAME[mapShown] || 'świata'}, zaznaczony kraj: ${COUNTRIES[st.dest]}`);
}

// Odwzorowanie Mercatora z parametrami z pliku kraju (patrz scripts/build_mapy_krajow.mjs)
const project = (m, lon, lat) => {
  const l = ((lon - m.lon0 + 540) % 360) - 180;
  const p = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [m.tx + m.k * l * Math.PI / 180, m.ty - m.k * Math.log(Math.tan(Math.PI / 4 + p / 2))];
};
async function paintCountry(seq) {
  const code = st.dest, q = placeQuery();
  const m = await loadCountry(code);
  if (seq !== mapSeq) return;
  if (!m) { noCountryMap.add(code); paintMap(); return; }          // brak mapy kraju (bardzo rzadkie) → mapa kontynentu
  const svg = $('#miniMap');
  const key = `kraj:${code}`;
  if (mapShown !== key) {
    mapShown = key;
    svg.replaceChildren(pathEl(m.bg, '#E9E0DA'), pathEl(m.c, '#EBA7B8'));
  }
  svg.querySelectorAll('[data-place]').forEach((e) => e.remove());
  const label = `Mapa: ${COUNTRIES[code]}`;
  svg.setAttribute('aria-label', label);
  let placeBox = null;
  if (q) {
    const place = await loadPlace(code, q);
    if (seq !== mapSeq) return;
    if (place) {
      let box;
      if (place.kind === 'region' && place.geo) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        const d = place.geo.map((poly) => poly.map((ring) => `M${ring.map(([lon, lat]) => {
          const [x, y] = project(m, lon, lat);
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join('L')}Z`).join('')).join('');
        const reg = pathEl(d, '#C47A8E', { 'fill-opacity': '.9', 'fill-rule': 'evenodd' });
        reg.dataset.place = '1'; svg.append(reg);
        box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        if (box.w < 40 && box.h < 40) { reg.remove(); box = null; }   // mały region (np. wyspa) → zamiast obrysu kropka
      }
      const [x, y] = project(m, place.lon, place.lat);
      if (!box) {
        const dot = svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: '13', fill: '#C47A8E', stroke: '#FFFFFF', 'stroke-width': '2.5', 'vector-effect': 'non-scaling-stroke' });
        dot.dataset.place = '1'; dot.dataset.r = '13'; svg.append(dot);
        box = { x: x - 10, y: y - 10, w: 20, h: 20 };
      }
      placeBox = box;
      svg.setAttribute('aria-label', `${label}, zaznaczone: ${placeLabel(st.place)}`);
    }
  }
  // Kraj (główna część) + miejsce w widocznej części mapki; Wyspy Kanaryjskie itp. poszerzą widok same
  const [x0, y0, x1, y1] = m.b || [56, 56, W - 56, H - 56];
  let u = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  if (placeBox) {
    const ux0 = Math.min(u.x, placeBox.x), uy0 = Math.min(u.y, placeBox.y);
    u = { x: ux0, y: uy0, w: Math.max(u.x + u.w, placeBox.x + placeBox.w) - ux0, h: Math.max(u.y + u.h, placeBox.y + placeBox.h) - uy0 };
  }
  u = { x: u.x - 12, y: u.y - 12, w: u.w + 24, h: u.h + 24 };
  setView(fitVisible(u, 0), sizeDots);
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
// Miasto/region: przyciski tylko z miastami, dla których są gotowe okładki, plus „Własne miasto/region” do wpisania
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
  chip(COUNTRIES[st.dest], !st.place, () => { st.place = null; st.ci = 0; $('#placeInput').hidden = true; render(); });
  places.forEach((p) => chip(p.pl || p.en, st.place?.en === p.en && !st.place.custom, () => { st.place = { ...p }; st.ci = 0; $('#placeInput').hidden = true; render(); }));
  chip(st.place?.custom ? st.place.en : 'Własne miasto/region', !!st.place?.custom, () => { const i = $('#placeInput'); i.hidden = false; i.value = st.place?.custom ? st.place.en : ''; i.focus(); });
  // Telefon: zamiast rzędu przycisków jedna lista rozwijana (te same opcje)
  const sel = $('#placeSelect');
  sel.innerHTML = '';
  const opt = (v, t, on) => { const o = document.createElement('option'); o.value = v; o.textContent = t; o.selected = on; sel.append(o); };
  opt('', COUNTRIES[st.dest], !st.place);
  places.forEach((p, i) => opt(String(i), p.pl || p.en, st.place?.en === p.en && !st.place.custom));
  opt('inne', st.place?.custom ? st.place.en : 'Własne miasto/region', !!st.place?.custom);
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
    img.hidden = true; nav.hidden = true; $('#bookCol').hidden = true; cover.classList.remove('has-img', 'titled'); cover.classList.toggle('own-start', !n); $('#bookLabel').classList.remove('mock');
    if (!window.PT_OFFLINE_SITE) $('#startBtn').setAttribute('href', n ? `/okladka?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}${placeQ}` : `/edytor?kraj=${code}&strony=${st.pages}&jezyk=${st.lang}${placeQ}`);
    return;
  }
  st.ci = ((st.ci || 0) % n + n) % n;
  nav.hidden = n < 2;
  $('#coverIdx').textContent = `${st.ci + 1} / ${n}`;
  const c = list[st.ci];
  // Okładka z kolekcji: link do całej serii na stronie Albumy
  const col = c.collection && window.PT.COLLECTIONS?.[c.collection];
  $('#bookCol').hidden = !col;
  if (col) { $('#bookCol').innerHTML = `Kolekcja ${window.PT.esc(col.name)}<span class="col-more"> – zobacz całą serię</span> →`; $('#bookCol').href = `/kolekcje?kolekcja=${c.collection}`; }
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
// Telefon: przypięty przycisk na dole, dopóki nie widać formularza z kierunkiem ani stopki
(() => {
  const bar = document.getElementById('mobileCta');
  if (!bar || !('IntersectionObserver' in window)) return;
  const seen = new Set();
  const update = () => { bar.hidden = !matchMedia('(max-width: 760px)').matches || seen.size > 0; document.body.classList.toggle('has-mobile-cta', !bar.hidden); };
  const io = new IntersectionObserver((ents) => { ents.forEach((en) => (en.isIntersecting ? seen.add(en.target) : seen.delete(en.target))); update(); });
  [document.querySelector('.ticket'), document.querySelector('.final'), document.getElementById('siteFooter')].filter(Boolean).forEach((t) => io.observe(t));
  addEventListener('resize', update);
  bar.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); input.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); input.focus({ preventScroll: true }); });
  update();
})();
$('#finalBtn').addEventListener('click', (e) => { e.preventDefault(); input.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); input.focus({ preventScroll: true }); });

window.PTHome = { render };
window.addEventListener('pt:prices', render);
loadMap();
render();
window.PT.updateCartBadge();
})();

// Kolekcje na stronie głównej: 5 kafelków (wachlarz 3 okładek), klik → Albumy z filtrem kolekcji
(() => {
  const C = window.PT.COLLECTIONS || {};
  const box = document.getElementById('homeColRow');
  if (!box || !Object.keys(C).length) return;
  const esc = window.PT.esc;
  fetch('/api/gotowe-okladki?lekko=1').then((r) => r.json()).catch(() => []).then((list) => {
    if (!Array.isArray(list)) return;
    const groups = Object.keys(C).map((k) => [k, list.filter((c) => c.collection === k)]).filter(([, l]) => l.length);
    if (!groups.length) return;
    box.innerHTML = groups.map(([k, l]) => `
      <a class="col-card" href="/kolekcje?kolekcja=${k}">
        <span class="col-imgs">${l.slice(0, 3).map((c) => `<img src="${esc(String(c.url).replace('/assets/gotowe-okladki/', '/assets/min/gotowe-okladki/s/'))}" alt="" loading="lazy" decoding="async">`).join('')}</span>
        <strong>${esc(C[k].name)}</strong>
        <span class="small">${l.length} ${l.length < 5 ? 'okładki' : 'okładek'}</span>
      </a>`).join('');
    document.getElementById('homeCols').hidden = false;
  });
})();
