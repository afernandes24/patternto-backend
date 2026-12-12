/* PatternTo – edytor albumu
 * Czysty JavaScript, bez bibliotek. Wszystkie wymiary stron w milimetrach.
 *
 * Wymiary (te same co w starym edytorze, zgodne z szablonami Gelato):
 *   - strona środkowa: 216 × 286 mm
 *   - okładka (rozkładówka tył + grzbiet + przód): (472 + grzbiet) × 326 mm
 *     30/50 stron → grzbiet 6 mm (478 mm), 100 stron → 11 mm (483 mm)
 *
 * Projekt zapisuje się w przeglądarce: stan w localStorage, zdjęcia w IndexedDB.
 */
(() => {
'use strict';

// ── Konfiguracja ──────────────────────────────────────────────────────────────
const PAGE_W = 216;
const PAGE_H = 286;
const COVER_H = 326;
const COVER_WRAP = 20;          // zawinięcie okładki na każdej krawędzi (mm)
const MIN_PAGES = 20;
const MAX_PAGES = 100;
const ENDPAPER_PAGES = 1;       // puste wyklejki na początku i na końcu PDF – SPRAWDZIĆ ze specyfikacją Gelato
const PRINT_DPI = 200;          // rozdzielczość zdjęć w PDF
const LOWRES_DPI = 150;         // poniżej – ostrzeżenie o jakości
const API_BASE = window.PATTERNTO_API || '';
const STICKER_BASE = API_BASE + '/assets/stickers/';
const FONT_FACES = [{"family": "Anton", "weight": 400, "file": "anton-latin-400-normal.woff2", "range": "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"}, {"family": "Anton", "weight": 400, "file": "anton-latin-ext-400-normal.woff2", "range": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"}, {"family": "DM Sans", "weight": 400, "file": "dm-sans-latin-400-normal.woff2", "range": "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"}, {"family": "DM Sans", "weight": 400, "file": "dm-sans-latin-ext-400-normal.woff2", "range": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"}, {"family": "DM Sans", "weight": 700, "file": "dm-sans-latin-700-normal.woff2", "range": "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"}, {"family": "DM Sans", "weight": 700, "file": "dm-sans-latin-ext-700-normal.woff2", "range": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"}];
const STORAGE_KEY = 'pt-album-v1';
const CART_KEY = 'pt-cart-v1';

// Grubość grzbietu: 6 mm do 50 stron, potem liniowo do 11 mm przy 100 stronach.
// Przy dowolnej liczbie stron SPRAWDZIĆ w Gelato (Cover dimensions API).
function spineMm(pages) {
  if (pages <= 50) return 6;
  return Math.round((6 + (pages - 50) * 0.1) * 10) / 10;
}
const coverW = (pages) => 472 + spineMm(pages);

const COUNTRIES = {
  AL: 'Albania', AT: 'Austria', BA: 'Bośnia i Hercegowina', BE: 'Belgia', BG: 'Bułgaria', CH: 'Szwajcaria',
  CY: 'Cypr', CZ: 'Czechy', DE: 'Niemcy', DK: 'Dania', EE: 'Estonia', ES: 'Hiszpania', FI: 'Finlandia',
  FR: 'Francja', GB: 'Wielka Brytania', GR: 'Grecja', HR: 'Chorwacja', HU: 'Węgry', IE: 'Irlandia',
  IS: 'Islandia', IT: 'Włochy', LT: 'Litwa', LU: 'Luksemburg', LV: 'Łotwa', MD: 'Mołdawia', ME: 'Czarnogóra',
  MK: 'Macedonia Północna', NL: 'Holandia', NO: 'Norwegia', PL: 'Polska', PT: 'Portugalia', RO: 'Rumunia',
  RS: 'Serbia', SE: 'Szwecja', SI: 'Słowenia', SK: 'Słowacja', TR: 'Turcja', UA: 'Ukraina', XK: 'Kosowo',
};
const COVER_COLORS = ['#E3A9A4', '#B9C7AE', '#E6C29C', '#A9BFD4', '#CDB3D6', '#E7B49A', '#F2BED7', '#D9C2B6'];
const TEXT_COLORS = ['#3B2A2E', '#FFFFFF', '#9E4F57', '#F3E3C3', '#2F4858'];
const PAGE_BGS = ['#FFFFFF', '#F7EFE8', '#F4DCD2', '#F6DDE3', '#E3A9A4', '#E9EFE6', '#B9C7AE', '#A9BFD4', '#E6C29C', '#3B2A2E'];
const SHAPE_COLORS = ['#F2BED7', '#E3A9A4', '#9E4F57', '#F4DCD2', '#B9C7AE', '#A9BFD4', '#E6C29C', '#3B2A2E', '#FFFFFF'];
const FRAME_COLORS = ['#FFFFFF', '#3B2A2E', '#9E4F57', '#F2BED7', '#E6C29C'];

// Wzory tła (okładka i strony): kafelek SVG powtarzany co size mm
const PATTERNS = {
  none:    { name: 'Brak' },
  dots:    { name: 'Kropki',    size: [8, 8],   svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><circle cx='5' cy='5' r='1.5' fill='${c}'/></svg>` },
  stripes: { name: 'Paski',     size: [8, 8],   svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><path d='M-2 12L12 -2M-2 2L2 -2M8 12L12 8' stroke='${c}' stroke-width='1.8'/></svg>` },
  grid:    { name: 'Kratka',    size: [10, 10], svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><path d='M10 0H0V10' fill='none' stroke='${c}' stroke-width='.7'/></svg>` },
  checks:  { name: 'Szachownica', size: [14, 14], svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><rect width='5' height='5' fill='${c}'/><rect x='5' y='5' width='5' height='5' fill='${c}'/></svg>` },
  waves:   { name: 'Fale',      size: [16, 8],  svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='10'><path d='M0 5 Q5 0 10 5 T20 5' fill='none' stroke='${c}' stroke-width='1.3'/></svg>` },
  zigzag:  { name: 'Zygzak',    size: [14, 7],  svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='10'><path d='M0 7L5 3L10 7L15 3L20 7' fill='none' stroke='${c}' stroke-width='1.3'/></svg>` },
  hearts:  { name: 'Serduszka', size: [12, 12], svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><path d='M5 8.4L2 5.4A1.75 1.75 0 0 1 5 3A1.75 1.75 0 0 1 8 5.4Z' fill='${c}'/></svg>` },
  stars:   { name: 'Gwiazdki',  size: [12, 12], svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><polygon points='5,1.6 6,4 8.5,4 6.5,5.6 7.2,8.2 5,6.7 2.8,8.2 3.5,5.6 1.5,4 4,4' fill='${c}'/></svg>` },
  palms:   { name: 'Liście',    size: [16, 16], svg: (c) => `<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><path d='M4 14C4 8 9 4 15 4C15 10 10 14 4 14Z' fill='${c}'/><path d='M4 14L13 6' stroke='white' stroke-opacity='.5' stroke-width='.6'/></svg>` },
};
const PATTERN_ORDER = Object.keys(PATTERNS);
function patternStyle(id, color) {
  const p = PATTERNS[id];
  if (!p || !p.svg) return { backgroundImage: 'none' };
  const url = `url("data:image/svg+xml,${encodeURIComponent(p.svg(color))}")`;
  return { backgroundImage: url, backgroundSize: `${p.size[0]}mm ${p.size[1]}mm` };
}

// Kształty do dodania na stronę (SVG 100×100, rozciągane do w×h)
const SHAPES = {
  rect:    { name: 'Prostokąt',   svg: "<rect width='100' height='100'/>" },
  rounded: { name: 'Zaokrąglony', svg: "<rect width='100' height='100' rx='16'/>" },
  circle:  { name: 'Koło',        svg: "<ellipse cx='50' cy='50' rx='50' ry='50'/>" },
  arch:    { name: 'Łuk',         svg: "<path d='M0 100V50A50 50 0 0 1 100 50V100Z'/>" },
  heart:   { name: 'Serce',       svg: "<path d='M50 92L10 52A23 23 0 0 1 50 17A23 23 0 0 1 90 52Z'/>" },
  star:    { name: 'Gwiazda',     svg: "<polygon points='50,3 61,37 97,37 68,58 79,94 50,72 21,94 32,58 3,37 39,37'/>" },
  blob:    { name: 'Plama',       svg: "<path d='M52 3C80 5 99 25 96 54C93 82 70 99 44 96C18 93 1 74 4 47C7 20 26 1 52 3Z'/>" },
  line:    { name: 'Linia',       svg: "<rect width='100' height='100'/>", w: 120, h: 1.5 },
};
const SHAPE_ORDER = Object.keys(SHAPES);
function shapeSvg(type, color, opacity = 1) {
  return `<svg viewBox='0 0 100 100' preserveAspectRatio='none' xmlns='http://www.w3.org/2000/svg' style='width:100%;height:100%;display:block'><g fill='${color}' fill-opacity='${opacity}'>${SHAPES[type]?.svg || SHAPES.rect.svg}</g></svg>`;
}
const FRAME_RADIUS = { rect: '0', rounded: '5mm', oval: '50%' };


// Układy stron: prostokąty [x, y, w, h] w mm
const M = 14, G = 5;
const FULL_W = PAGE_W - 2 * M;               // 188
const BOX_H = 236;                            // wysokość pola zdjęć (nad podpisem)
const HALF_W = (FULL_W - G) / 2;              // 91.5
const HALF_H = (BOX_H - G) / 2;               // 115.5
const CAPTION = [M, M + BOX_H + 4, FULL_W, 20];
const LAYOUTS = {
  '1':    { name: 'Jedno',        slots: [[M, M, FULL_W, BOX_H]] },
  '2v':   { name: 'Dwa obok',     slots: [[M, M, HALF_W, BOX_H], [M + HALF_W + G, M, HALF_W, BOX_H]] },
  '2h':   { name: 'Dwa pod sobą', slots: [[M, M, FULL_W, HALF_H], [M, M + HALF_H + G, FULL_W, HALF_H]] },
  '3':    { name: 'Trzy',         slots: [[M, M, FULL_W, HALF_H], [M, M + HALF_H + G, HALF_W, HALF_H], [M + HALF_W + G, M + HALF_H + G, HALF_W, HALF_H]] },
  '4':    { name: 'Cztery',       slots: [[M, M, HALF_W, HALF_H], [M + HALF_W + G, M, HALF_W, HALF_H], [M, M + HALF_H + G, HALF_W, HALF_H], [M + HALF_W + G, M + HALF_H + G, HALF_W, HALF_H]] },
  'full': { name: 'Na całą',      slots: [[0, 0, PAGE_W, PAGE_H]], noCaption: true },
  'text': { name: 'Tylko tekst',  slots: [], caption: [24, 40, PAGE_W - 48, PAGE_H - 80] },
};
// Kolejność przycisków (klucze liczbowe JS sortuje inaczej niż zapisano)
const LAYOUT_ORDER = ['1', '2v', '2h', '3', '4', 'full', 'text'];
const TEXT_SIZES = { S: 3.6, M: 4.6, L: 6.4 };        // mm (ok. 10 / 13 / 18 pt)
const TEXT_SIZES_BIG = { S: 5, M: 7, L: 10 };
const CAPTION_MAX = 160;
const TEXT_MAX = 1200;

// ── Pomocnicze ───────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MM_PX = 96 / 25.4; // ile px CSS ma 1 mm

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
}
const mm = (v) => `${Math.round(v * 1000) / 1000}mm`;

// ── Zdjęcia w IndexedDB ──────────────────────────────────────────────────────
const db = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('patternto-editor', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('photos', mode);
      const out = fn(t.objectStore('photos'));
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    put: (id, val) => tx('readwrite', (s) => s.put(val, id)),
    get: (id) => tx('readonly', (s) => s.get(id)),
    del: (id) => tx('readwrite', (s) => s.delete(id)),
    clear: () => tx('readwrite', (s) => s.clear()),
  };
})();

const viewUrls = new Map(); // id → objectURL podglądu

async function loadViewUrl(id) {
  if (viewUrls.has(id)) return viewUrls.get(id);
  const rec = await db.get(id);
  if (!rec) return null;
  const url = URL.createObjectURL(rec.view);
  viewUrls.set(id, url);
  return url;
}

async function processFile(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const resize = async (max, q) => {
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    return { blob, w, h };
  };
  const full = await resize(3000, 0.9);
  const view = await resize(1200, 0.82);
  bmp.close?.();
  const id = uid();
  await db.put(id, { full: full.blob, view: view.blob });
  viewUrls.set(id, URL.createObjectURL(view.blob));
  return { id, w: full.w, h: full.h, name: file.name };
}

// ── Stan albumu ──────────────────────────────────────────────────────────────
let state = null;
let current = 'cover';          // 'cover' albo indeks strony (0..n-1)
let selection = null;           // { kind: 'slot'|'sticker'|'cover', index }
let undoStack = [];
let redoStack = [];
let saveTimer = null;
const overflowPages = new Set();

function newPage() {
  return {
    id: uid(), layout: '1', bg: '#FFFFFF', pattern: 'none', patternColor: '#F2BED7',
    frame: { shape: 'rect', border: 0, color: '#FFFFFF' },
    slots: [], text: '', textSize: 'M', textColor: '#3B2A2E', font: 'sans', stickers: [],
  };
}

// Uzupełnia brakujące pola (projekty zapisane starszą wersją edytora)
function normalize(st) {
  st.pages.forEach((p) => {
    const d = newPage();
    for (const k of Object.keys(d)) if (p[k] === undefined) p[k] = d[k];
  });
  const c = st.cover;
  if (!c.center) c.center = { mode: 'photo', shape: 'square', size: 130, photo: null, graphic: null };
  if (c.photo !== undefined) { if (c.photo?.photo) c.center.photo = c.photo; delete c.photo; }
  if (!c.pattern) { c.pattern = 'none'; c.patternColor = '#FFFFFF'; }
  return st;
}

function newAlbum(dest, pages) {
  const code = COUNTRIES[dest] ? dest : 'GR';
  const idx = Object.keys(COUNTRIES).indexOf(code);
  return {
    v: 1,
    id: uid(),
    dest: code,
    cover: {
      title: COUNTRIES[code].toUpperCase(),
      titleAuto: true,
      year: String(new Date().getFullYear()),
      yearColor: '#3B2A2E',
      titleColor: '#3B2A2E',
      bg: COVER_COLORS[idx % COVER_COLORS.length],
      pattern: 'none',
      patternColor: '#FFFFFF',
      center: { mode: 'photo', shape: 'square', size: 130, photo: null, graphic: null },
    },
    photos: [],
    pages: Array.from({ length: clamp(pages, MIN_PAGES, MAX_PAGES) }, newPage),
    updatedAt: Date.now(),
  };
}

function save() {
  clearTimeout(saveTimer);
  setStatus('Zapisywanie…');
  saveTimer = setTimeout(() => {
    try {
      state.updatedAt = Date.now();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStatus('Zapisano w przeglądarce');
    } catch (e) {
      setStatus('Nie udało się zapisać – brak miejsca w przeglądarce');
    }
  }, 400);
}
function setStatus(t) { $('#saveStatus').textContent = t; }

// Każda zmiana przechodzi przez mutate() – dzięki temu działa Cofnij/Ponów.
function mutate(fn, { full = false } = {}) {
  const before = JSON.stringify(state);
  fn();
  if (JSON.stringify(state) === before) return;
  pushUndo(before);
  afterChange(full);
}
function pushUndo(before) {
  undoStack.push(before);
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
function afterChange(full) {
  save();
  renderStage();
  renderPanel();
  if (full) renderStrip(); else updateStripItem(current);
  updateHeader();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(state));
  state = JSON.parse(undoStack.pop());
  fixCurrent();
  selection = null;
  afterChange(true);
  updateUndoButtons();
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(state));
  state = JSON.parse(redoStack.pop());
  fixCurrent();
  selection = null;
  afterChange(true);
  updateUndoButtons();
}
function updateUndoButtons() {
  $('#undoBtn').disabled = !undoStack.length;
  $('#redoBtn').disabled = !redoStack.length;
}
function fixCurrent() {
  if (current !== 'cover' && current >= state.pages.length) current = state.pages.length - 1;
}

const photoMeta = (id) => state.photos.find((p) => p.id === id);
const pageAt = (key) => (key === 'cover' ? null : state.pages[key]);
const pageLabel = (key) => (key === 'cover' ? 'Okładka' : `Strona ${key + 1}`);

// ── Geometria zdjęcia w ramce (kadrowanie) ───────────────────────────────────
// slot: { photo, zoom (1–3), ox, oy (-1…1) } → pozycja obrazka w mm
function placement(slot, w, h) {
  const meta = photoMeta(slot.photo);
  if (!meta) return null;
  const zoom = slot.zoom || 1;
  const s = Math.max(w / meta.w, h / meta.h) * zoom; // mm na piksel
  const dw = meta.w * s, dh = meta.h * s;
  const left = (w - dw) / 2 + (slot.ox || 0) * (dw - w) / 2;
  const top = (h - dh) / 2 + (slot.oy || 0) * (dh - h) / 2;
  return { s, dw, dh, left, top, dpi: 25.4 / s, meta };
}

function slotRects(page) {
  return LAYOUTS[page.layout]?.slots || [];
}
function captionRect(page) {
  const L = LAYOUTS[page.layout];
  if (L.noCaption) return null;
  return L.caption || CAPTION;
}

// ── Rysowanie strony (wspólne dla edytora, miniatur, podglądu i PDF) ─────────
// opts.mode: 'edit' | 'thumb' | 'view' | 'print'
// opts.img(photoId, slot, w, h) → { src, left, top, w, h } (tylko print)
function buildPage(key, opts) {
  return key === 'cover' ? buildCover(opts) : buildInterior(state.pages[key], key, opts);
}

function photoImg(slotData, w, h, opts) {
  if (opts.mode === 'print') {
    const p = opts.printImgs.get(slotData);
    return p ? el('img', { src: p, alt: '', style: { left: 0, top: 0, width: '100%', height: '100%' } }) : null;
  }
  const pl = placement(slotData, w, h);
  const url = viewUrls.get(slotData.photo);
  if (!pl || !url) return null;
  return el('img', {
    src: url, alt: '', draggable: 'false',
    style: { left: mm(pl.left), top: mm(pl.top), width: mm(pl.dw), height: mm(pl.dh) },
  });
}

function buildInterior(page, index, opts) {
  const edit = opts.mode === 'edit';
  const root = el('div', { class: 'pg', style: { width: mm(PAGE_W), height: mm(PAGE_H), backgroundColor: page.bg, ...patternStyle(page.pattern, page.patternColor) } });

  // elementy „pod zdjęciami”
  page.stickers.forEach((st, i) => { if (st.under) root.append(buildSticker(st, i, opts)); });

  const full = page.layout === 'full';
  const fr = page.frame || { shape: 'rect', border: 0, color: '#FFFFFF' };
  slotRects(page).forEach(([x, y, w, h], i) => {
    const data = page.slots[i];
    const has = data && data.photo && photoMeta(data.photo);
    if (opts.mode === 'print' && !has) return; // puste miejsca nie drukują się
    const slot = el('div', {
      class: 'slot' + (has ? ' has-photo' : ' empty') + (edit && selection?.kind === 'slot' && selection.index === i ? ' selected' : ''),
      style: { left: mm(x), top: mm(y), width: mm(w), height: mm(h), borderRadius: full ? '0' : FRAME_RADIUS[fr.shape] || '0' },
      'data-slot': i,
    });
    if (has) {
      const img = photoImg(data, w, h, opts);
      if (img) slot.append(img);
      if (!full && fr.border > 0) slot.append(el('span', { class: 'frame', style: { border: `${fr.border}mm solid ${fr.color}`, borderRadius: 'inherit' } }));
      if (edit) {
        const pl = placement(data, w, h);
        if (pl && pl.dpi < LOWRES_DPI) slot.append(el('span', { class: 'lowres', text: 'Słaba jakość' }));
      }
    } else if (edit) {
      slot.setAttribute('role', 'button');
      slot.setAttribute('tabindex', '0');
      slot.setAttribute('aria-label', `Dodaj zdjęcie w miejscu ${i + 1}`);
      slot.append(el('span', { class: 'add' }, plusIcon(), 'Dodaj zdjęcie'));
    }
    root.append(slot);
  });

  const cr = captionRect(page);
  if (cr && (page.text || edit)) {
    const big = page.layout === 'text';
    const size = (big ? TEXT_SIZES_BIG : TEXT_SIZES)[page.textSize] || TEXT_SIZES.M;
    const cap = el('div', {
      class: 'caption' + (!page.text ? ' empty' : ''),
      'data-placeholder': edit ? (big ? 'Wpisz tekst w panelu po prawej' : 'Podpis (opcjonalnie)') : '',
      style: {
        left: mm(cr[0]), top: mm(cr[1]), width: mm(cr[2]), height: mm(cr[3]),
        fontSize: mm(size), color: page.textColor,
        fontFamily: page.font === 'display' ? 'Anton, sans-serif' : "'DM Sans', sans-serif",
        letterSpacing: page.font === 'display' ? '.02em' : '0',
      },
    });
    if (page.text) cap.append(el('span', { text: page.text }));
    root.append(cap);
  }

  page.stickers.forEach((st, i) => { if (!st.under) root.append(buildSticker(st, i, opts)); });
  return root;
}

// Element na stronie: naklejka (PNG) albo kształt (SVG). Wspólny kod przesuwania.
function buildSticker(st, i, opts) {
  const edit = opts.mode === 'edit';
  const h = st.h || st.w;
  const box = el('div', {
    class: 'sticker' + (st.kind === 'shape' ? ' shape' : '') + (edit && selection?.kind === 'sticker' && selection.index === i ? ' selected' : ''),
    'data-sticker': i,
    style: { left: mm(st.x - st.w / 2), top: mm(st.y - h / 2), width: mm(st.w), height: mm(h), transform: `rotate(${st.rot || 0}deg)` },
  });
  if (st.kind === 'shape') {
    box.innerHTML = shapeSvg(st.shape, st.color, (st.opacity ?? 100) / 100);
  } else {
    const src = opts.mode === 'print' ? opts.printStickers.get(st.src) : STICKER_BASE + st.src + '.png';
    box.append(el('img', { src, alt: '', draggable: 'false' }));
  }
  if (edit) {
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', (st.kind === 'shape' ? 'Kształt' : 'Naklejka') + ' – przeciągnij, żeby przesunąć');
    box.append(el('span', { class: 'handle', 'data-handle': i, 'aria-hidden': 'true' }));
  }
  return box;
}

// Pole na środku przodu okładki (zdjęcie albo grafika)
function coverCenterBox() {
  const n = state.pages.length;
  const W = coverW(n), sp = spineMm(n);
  const back = (W - sp) / 2;
  const frontX = back + sp;
  const visW = back - COVER_WRAP;            // widoczny przód (bez zawinięcia)
  const S = clamp(state.cover.center.size || 130, 80, 170);
  const cx = frontX + visW / 2;
  const cy = COVER_WRAP + (COVER_H - 2 * COVER_WRAP) * 0.6;
  return { x: cx - S / 2, y: cy - S / 2, w: S, h: S, W, sp, back, frontX, visW };
}
const CENTER_RADIUS = (shape, S) => (shape === 'circle' ? '50%' : shape === 'arch' ? `${S / 2}mm ${S / 2}mm 0 0` : shape === 'rounded' ? '8mm' : '0');

function buildCover(opts) {
  const edit = opts.mode === 'edit';
  const c = state.cover;
  const box = coverCenterBox();
  const { W, sp, back, frontX, visW } = box;
  const root = el('div', { class: 'pg cover', style: { width: mm(W), height: mm(COVER_H), backgroundColor: c.bg, ...patternStyle(c.pattern, c.patternColor) } });

  // Nazwa kierunku, pod nią mniejszy rok wyrównany do prawej
  const safeX = frontX + 16, safeW = visW - 32, safeY = COVER_WRAP + 22;
  const len = c.title.length;
  const titleSize = len <= 7 ? 30 : len <= 10 ? 24 : len <= 14 ? 18 : 14;
  const yearSize = Math.max(9, Math.round(titleSize * 0.42));
  root.append(el('div', {
    class: 'cover-head',
    style: { left: mm(safeX), top: mm(safeY), maxWidth: mm(safeW) },
  },
  el('div', { class: 'cover-title', style: { fontSize: mm(titleSize), color: c.titleColor }, text: c.title }),
  c.year ? el('div', { class: 'cover-year', style: { fontSize: mm(yearSize), color: c.yearColor, marginTop: mm(titleSize * 0.12) }, text: c.year }) : null));

  // Środek: zdjęcie albo grafika
  const cen = c.center;
  const hasPhoto = cen.mode === 'photo' && cen.photo?.photo && photoMeta(cen.photo.photo);
  const hasGraphic = cen.mode === 'graphic' && cen.graphic;
  if (hasPhoto || hasGraphic || (edit && cen.mode !== 'none')) {
    const slot = el('div', {
      class: 'slot cover-center' + (hasPhoto ? ' has-photo' : hasGraphic ? ' has-graphic' : ' empty') + (edit && selection?.kind === 'cover' ? ' selected' : ''),
      'data-slot': 'cover',
      style: { left: mm(box.x), top: mm(box.y), width: mm(box.w), height: mm(box.h), borderRadius: CENTER_RADIUS(cen.shape, box.w), background: hasGraphic ? 'transparent' : undefined },
    });
    if (hasPhoto) {
      const img = photoImg(cen.photo, box.w, box.h, opts);
      if (img) slot.append(img);
      if (edit) {
        const pl = placement(cen.photo, box.w, box.h);
        if (pl && pl.dpi < LOWRES_DPI) slot.append(el('span', { class: 'lowres', text: 'Słaba jakość' }));
      }
    } else if (hasGraphic) {
      const src = opts.mode === 'print' ? opts.printStickers.get(cen.graphic) : STICKER_BASE + cen.graphic + '.png';
      slot.append(el('img', { src, alt: '', draggable: 'false', style: { left: 0, top: 0, width: '100%', height: '100%', objectFit: 'contain' } }));
    } else {
      slot.setAttribute('role', 'button');
      slot.setAttribute('tabindex', '0');
      slot.setAttribute('aria-label', 'Dodaj zdjęcie na środek okładki');
      slot.append(el('span', { class: 'add' }, plusIcon(), cen.mode === 'graphic' ? 'Wybierz grafikę' : 'Dodaj zdjęcie'));
    }
    root.append(slot);
  }

  // Napis na grzbiecie – tylko gdy grzbiet jest dość szeroki
  if (sp >= 8) {
    const len2 = COVER_H - 2 * COVER_WRAP - 40;
    root.append(el('div', {
      class: 'spine-text',
      style: {
        left: mm(back + sp / 2 - len2 / 2), top: mm(COVER_H / 2 - sp / 2), width: mm(len2), height: mm(sp),
        transform: 'rotate(90deg)', fontSize: mm(sp * 0.5), color: c.titleColor,
      },
      text: `${c.title}  ${c.year}`,
    }));
  }

  // Tył: mały znak sklepu
  root.append(el('div', {
    style: { position: 'absolute', left: mm(COVER_WRAP), width: mm(back - COVER_WRAP), top: mm(COVER_H - COVER_WRAP - 18), textAlign: 'center', fontFamily: 'Anton, sans-serif', fontSize: mm(5), color: c.titleColor, opacity: 0.8 },
    text: 'PatternTo',
  }));

  if (edit) {
    const guide = (x, y, w, h) => root.append(el('div', { class: 'guide', style: { left: mm(x), top: mm(y), width: mm(w), height: mm(h) } }));
    guide(COVER_WRAP, COVER_WRAP, W - 2 * COVER_WRAP, COVER_H - 2 * COVER_WRAP);
    guide(back, 0, sp, COVER_H);
    const label = (x, t) => root.append(el('div', { class: 'guide-label', style: { left: mm(x), top: mm(COVER_WRAP + 3) }, text: t }));
    label(COVER_WRAP + 4, 'Tył');
    label(frontX + 4, 'Przód');
    root.append(el('div', { class: 'guide-label', style: { left: mm(back + sp + 1), top: mm(COVER_H - COVER_WRAP - 8) }, text: `Grzbiet ${sp} mm` }));
  }
  return root;
}

function plusIcon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>';
  return s;
}

// ── Scena (duży podgląd edytowanej strony) ───────────────────────────────────
let stageScale = 1; // px na mm
function pageSizeMm(key) {
  return key === 'cover' ? [coverW(state.pages.length), COVER_H] : [PAGE_W, PAGE_H];
}

function renderStage() {
  const box = $('#stageBox');
  box.innerHTML = '';
  const [w, h] = pageSizeMm(current);
  const availW = Math.max(240, box.clientWidth - 10);
  const availH = Math.max(320, (window.innerWidth <= 820 ? 9999 : box.clientHeight - 10));
  stageScale = Math.min(availW / w, availH / h, 3.2);
  const holder = el('div', { class: 'page-holder editing', style: { width: `${w * stageScale}px`, height: `${h * stageScale}px` } });
  const scaler = el('div', { class: 'scaler', style: { transform: `scale(${stageScale / MM_PX})` } });
  const pg = buildPage(current, { mode: 'edit' });
  scaler.append(pg);
  holder.append(scaler);
  box.append(holder);
  attachStageEvents(pg);
  checkOverflow(pg);

  $('#pageTitle').textContent = pageLabel(current) + (current === 'cover' ? '' : ` z ${state.pages.length}`);
  $('#prevBtn').disabled = current === 'cover';
  $('#nextBtn').disabled = current !== 'cover' && current >= state.pages.length - 1;
  $('#stageHint').textContent = current === 'cover'
    ? 'Przerywana ramka to krawędź okładki po oprawie – wszystko poza nią zawija się na tekturę. Tytuł i rok zmienisz w panelu po prawej.'
    : 'Kliknij zdjęcie i przeciągnij, żeby je przesunąć w ramce. Powiększenie ustawisz w panelu po prawej. Strzałki ← → zmieniają stronę.';
}

function checkOverflow(pg) {
  if (current === 'cover') return;
  const cap = pg.querySelector('.caption');
  const span = cap?.querySelector('span');
  const over = !!(span && span.offsetHeight > cap.clientHeight + 1);
  cap?.classList.toggle('overflow', over);
  const had = overflowPages.has(current);
  if (over) overflowPages.add(current); else overflowPages.delete(current);
  if (had !== over) updateStripItem(current);
}

// Sprawdza wszystkie strony z tekstem (także te, których klient teraz nie ogląda)
function measureAllOverflow() {
  const box = el('div', { style: { position: 'fixed', left: '-20000px', top: '0', visibility: 'hidden' }, 'aria-hidden': 'true' });
  document.body.append(box);
  overflowPages.clear();
  state.pages.forEach((p, i) => {
    if (!p.text || !captionRect(p)) return;
    const pg = buildInterior(p, i, { mode: 'view' });
    box.append(pg);
    const cap = pg.querySelector('.caption');
    const span = cap?.querySelector('span');
    if (span && span.offsetHeight > cap.clientHeight + 1) overflowPages.add(i);
    pg.remove();
  });
  box.remove();
}

// ── Obsługa myszy/dotyku na scenie ───────────────────────────────────────────
function attachStageEvents(pg) {
  pg.addEventListener('pointerdown', onPointerDown);
  pg.addEventListener('keydown', (e) => {
    const slot = e.target.closest?.('.slot.empty');
    if (slot && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onEmptySlot(slot.dataset.slot); }
  });
  pg.querySelectorAll('.slot').forEach((s) => {
    s.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].some((t) => t === 'text/pt-photo' || t === 'Files')) return;
      e.preventDefault(); s.classList.add('drop-ok');
    });
    s.addEventListener('dragleave', () => s.classList.remove('drop-ok'));
    s.addEventListener('drop', async (e) => {
      e.preventDefault(); s.classList.remove('drop-ok');
      const id = e.dataTransfer.getData('text/pt-photo');
      if (id) return assignPhoto(s.dataset.slot, id);
      const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
      if (files.length) {
        const added = await uploadFiles(files);
        if (added[0]) assignPhoto(s.dataset.slot, added[0].id);
      }
    });
  });
}

function slotDataFor(slotKey) {
  if (slotKey === 'cover') return state.cover.center.photo;
  return pageAt(current).slots[+slotKey];
}
function slotSizeFor(slotKey) {
  if (slotKey === 'cover') { const b = coverCenterBox(); return [b.w, b.h]; }
  const r = slotRects(pageAt(current))[+slotKey];
  return [r[2], r[3]];
}

let drag = null;
function onPointerDown(e) {
  if (e.button !== 0) return;
  const handle = e.target.closest('.handle');
  const stickerEl = e.target.closest('.sticker');
  const slotEl = e.target.closest('.slot');
  const pg = e.currentTarget;

  if (stickerEl && current !== 'cover') {
    const i = +stickerEl.dataset.sticker;
    const st = pageAt(current).stickers[i];
    const sel = selection?.kind === 'sticker' && selection.index === i;
    selection = { kind: 'sticker', index: i };
    if (!sel) { showTab('page'); renderStageKeepDrag(); renderPanel(); }
    drag = { type: handle ? 'resize' : 'move', i, x0: e.clientX, y0: e.clientY, st0: { ...st }, before: JSON.stringify(state) };
    startDrag(e);
    return;
  }
  if (slotEl) {
    const key = slotEl.dataset.slot;
    const data = slotDataFor(key);
    if (!data || !data.photo || !photoMeta(data.photo)) { onEmptySlot(key); return; }
    selection = key === 'cover' ? { kind: 'cover' } : { kind: 'slot', index: +key };
    showTab('page'); renderStageKeepDrag(); renderPanel();
    const [w, h] = slotSizeFor(key);
    drag = { type: 'pan', key, x0: e.clientX, y0: e.clientY, ox0: data.ox || 0, oy0: data.oy || 0, w, h, before: JSON.stringify(state) };
    startDrag(e);
    return;
  }
  if (pg && selection) { selection = null; renderStage(); renderPanel(); }
}

function renderStageKeepDrag() { renderStage(); }

function startDrag(e) {
  e.preventDefault();
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp, { once: true });
}

function onPointerMove(e) {
  if (!drag) return;
  const dx = (e.clientX - drag.x0) / stageScale; // mm
  const dy = (e.clientY - drag.y0) / stageScale;
  if (drag.type === 'pan') {
    const data = slotDataFor(drag.key);
    const pl = placement({ ...data, ox: 0, oy: 0 }, drag.w, drag.h);
    const rx = (pl.dw - drag.w) / 2, ry = (pl.dh - drag.h) / 2;
    data.ox = rx > 0.01 ? clamp(drag.ox0 + dx / rx, -1, 1) : 0;
    data.oy = ry > 0.01 ? clamp(drag.oy0 + dy / ry, -1, 1) : 0;
    const img = $(`.page-holder [data-slot="${drag.key}"] img`);
    const np = placement(data, drag.w, drag.h);
    if (img && np) { img.style.left = mm(np.left); img.style.top = mm(np.top); }
  } else {
    const st = pageAt(current).stickers[drag.i];
    if (drag.type === 'move') {
      st.x = clamp(drag.st0.x + dx, 0, PAGE_W);
      st.y = clamp(drag.st0.y + dy, 0, PAGE_H);
    } else {
      const f = clamp((drag.st0.w + Math.max(dx, dy) * 2) / drag.st0.w, 0.1, 20);
      st.w = clamp(drag.st0.w * f, 3, 230);
      if (drag.st0.h) st.h = clamp(drag.st0.h * f, 1, 300);
    }
    const box = $(`.page-holder [data-sticker="${drag.i}"]`);
    const sh = st.h || st.w;
    if (box) Object.assign(box.style, { left: mm(st.x - st.w / 2), top: mm(st.y - sh / 2), width: mm(st.w), height: mm(sh) });
  }
}

function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove);
  if (!drag) return;
  const before = drag.before;
  drag = null;
  if (JSON.stringify(state) !== before) { pushUndo(before); afterChange(false); }
}

function onEmptySlot(key) {
  if (key === 'cover' && state.cover.center.mode === 'graphic') {
    selection = { kind: 'cover' };
    showTab('page'); renderStage(); renderPanel();
    $('#centerGraphics')?.scrollIntoView({ block: 'center' });
    toast('Wybierz grafikę w panelu po prawej.');
    return;
  }
  selection = key === 'cover' ? { kind: 'cover' } : { kind: 'slot', index: +key };
  replaceTarget = key;
  if (!state.photos.length) {
    pendingSlot = key;
    $('#slotFileInput').click();
  } else {
    showTab('photos');
    toast('Wybierz zdjęcie z listy po prawej albo przeciągnij je na stronę.');
  }
  renderStage(); renderPanel();
}

function assignPhoto(slotKey, photoId) {
  mutate(() => {
    const val = { photo: photoId, zoom: 1, ox: 0, oy: 0 };
    if (slotKey === 'cover') { state.cover.center.photo = val; state.cover.center.mode = 'photo'; }
    else pageAt(current).slots[+slotKey] = val;
  });
  selection = slotKey === 'cover' ? { kind: 'cover' } : { kind: 'slot', index: +slotKey };
  renderStage(); renderPanel(); renderTray();
}

// Kliknięcie zdjęcia na liście:
//  1) jeśli klient kliknął wcześniej puste miejsce albo „Zamień zdjęcie” → tam,
//  2) w przeciwnym razie → pierwsze wolne miejsce na stronie,
//  3) gdy wolnych nie ma → podmień zaznaczone (albo pierwsze).
let replaceTarget = null;
function placeFromTray(photoId) {
  if (current === 'cover') { replaceTarget = null; return assignPhoto('cover', photoId); }
  const page = pageAt(current);
  if (replaceTarget != null && replaceTarget !== 'cover') { const t = replaceTarget; replaceTarget = null; return assignPhoto(String(t), photoId); }
  const n = slotRects(page).length;
  if (!n) { toast('Ten układ nie ma miejsca na zdjęcia. Zmień układ strony.'); return; }
  for (let i = 0; i < n; i++) {
    if (!page.slots[i] || !photoMeta(page.slots[i].photo)) return assignPhoto(String(i), photoId);
  }
  assignPhoto(String(selection?.kind === 'slot' ? selection.index : 0), photoId);
}

// ── Lista stron (lewa kolumna) ───────────────────────────────────────────────
function stripKeys() { return ['cover', ...state.pages.map((_, i) => i)]; }

function renderStrip() {
  const strip = $('#strip');
  strip.innerHTML = '';
  stripKeys().forEach((key) => strip.append(stripItem(key)));
  strip.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}

function stripItem(key) {
  const [w, h] = pageSizeMm(key);
  const tw = key === 'cover' ? 76 : 40;
  const k = tw / w;
  const thumb = el('span', { class: 'thumb', style: { width: `${tw}px`, height: `${h * k}px` } });
  const scaler = el('span', { class: 'scaler', style: { transform: `scale(${k / MM_PX})` } });
  scaler.append(buildPage(key, { mode: 'thumb' }));
  thumb.append(scaler);
  const issues = key !== 'cover' && overflowPages.has(key);
  const btn = el('button', {
    type: 'button', class: 'page-tab', 'data-key': key, 'aria-current': String(current === key),
    onClick: () => goTo(key),
  }, thumb, el('span', { class: 'label' }, pageLabel(key), issues ? el('small', { text: 'Za długi tekst' }) : null));
  return btn;
}

function updateStripItem(key) {
  const old = $(`#strip [data-key="${key}"]`);
  if (old) old.replaceWith(stripItem(key));
}

function goTo(key) {
  if (key !== 'cover' && (key < 0 || key >= state.pages.length)) return;
  replaceTarget = null;
  const prev = current;
  current = key;
  selection = null;
  renderStage();
  renderPanel();
  updateStripItem(prev);
  updateStripItem(current);
  $(`#strip [data-key="${current}"]`)?.scrollIntoView({ block: 'nearest' });
}

// ── Panel ustawień ───────────────────────────────────────────────────────────
function showTab(name) {
  for (const t of ['page', 'photos', 'stickers']) {
    $(`#tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`#body-${t}`).hidden = t !== name;
  }
}

function swatchRow(colors, value, onPick, label) {
  const row = el('div', { class: 'swatches', role: 'group', 'aria-label': label });
  colors.forEach((c) => row.append(el('button', {
    type: 'button', class: 'swatch', style: { background: c }, 'aria-pressed': String(value.toLowerCase() === c.toLowerCase()),
    'aria-label': `Kolor ${c}`, onClick: () => onPick(c),
  })));
  const custom = el('input', { type: 'color', value, 'aria-label': `${label} – własny kolor` });
  custom.addEventListener('change', () => onPick(custom.value));
  row.append(custom);
  return row;
}

function group(title, ...children) {
  return el('div', { class: 'group' }, el('h3', { text: title }), ...children);
}

function cropControls(data, onClear) {
  const zoom = el('input', { type: 'range', min: '1', max: '3', step: '0.05', value: String(data.zoom || 1), 'aria-label': 'Powiększenie zdjęcia' });
  let before = null;
  zoom.addEventListener('pointerdown', () => { before = JSON.stringify(state); });
  zoom.addEventListener('input', () => {
    if (!before) before = JSON.stringify(state);
    data.zoom = +zoom.value;
    renderStage();
  });
  zoom.addEventListener('change', () => {
    if (before && JSON.stringify(state) !== before) { pushUndo(before); afterChange(false); }
    before = null;
  });
  return group('Zaznaczone zdjęcie',
    el('label', { class: 'note', text: 'Powiększenie (przeciągnij zdjęcie na stronie, żeby wybrać kadr)' }),
    zoom,
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn btn-small', text: 'Wyśrodkuj', onClick: () => mutate(() => { data.ox = 0; data.oy = 0; data.zoom = 1; }) }),
      el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień zdjęcie', onClick: () => { replaceTarget = selection?.kind === 'slot' ? selection.index : 'cover'; showTab('photos'); toast('Kliknij zdjęcie na liście, żeby je podmienić.'); } }),
      el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Usuń ze strony', onClick: onClear }),
    ),
  );
}

// Suwak z zapisem do historii dopiero po puszczeniu
function liveRange(attrs, get, set) {
  const r = el('input', { type: 'range', ...attrs, value: String(get()) });
  let before = null;
  r.addEventListener('input', () => { if (!before) before = JSON.stringify(state); set(+r.value); renderStage(); });
  r.addEventListener('change', () => { if (before && JSON.stringify(state) !== before) { pushUndo(before); afterChange(false); } before = null; });
  return r;
}

function patternPicker(value, bg, color, onPick, label) {
  const grid = el('div', { class: 'patterns', role: 'group', 'aria-label': label });
  PATTERN_ORDER.forEach((id) => grid.append(el('button', {
    type: 'button', class: 'pattern-btn', 'aria-pressed': String(value === id), 'aria-label': PATTERNS[id].name,
    style: { backgroundColor: bg, ...patternStyle(id, color), backgroundSize: PATTERNS[id].size ? `${PATTERNS[id].size[0] * 2.2}px ${PATTERNS[id].size[1] * 2.2}px` : '' },
    onClick: () => onPick(id),
  }, el('span', { class: 'pname', text: PATTERNS[id].name }))));
  return grid;
}

function elementControls(page, i) {
  const st = page.stickers[i];
  const isShape = st.kind === 'shape';
  const g = el('div', { class: 'group' }, el('h3', { text: isShape ? `Zaznaczony kształt: ${SHAPES[st.shape]?.name || ''}` : 'Zaznaczona naklejka' }));
  if (isShape) {
    g.append(swatchRow(SHAPE_COLORS, st.color, (c) => mutate(() => { st.color = c; }), 'Kolor kształtu'));
    g.append(el('label', { class: 'note', text: 'Szerokość' }), liveRange({ min: '3', max: '230', step: '1', 'aria-label': 'Szerokość' }, () => st.w, (v) => { st.w = v; }));
    g.append(el('label', { class: 'note', text: 'Wysokość' }), liveRange({ min: '1', max: '300', step: '0.5', 'aria-label': 'Wysokość' }, () => st.h || st.w, (v) => { st.h = v; }));
    g.append(el('label', { class: 'note', text: 'Krycie' }), liveRange({ min: '15', max: '100', step: '5', 'aria-label': 'Krycie' }, () => st.opacity ?? 100, (v) => { st.opacity = v; }));
  } else {
    g.append(el('label', { class: 'note', text: 'Rozmiar' }), liveRange({ min: '10', max: '180', step: '1', 'aria-label': 'Rozmiar naklejki' }, () => st.w, (v) => { st.w = v; }));
  }
  g.append(el('label', { class: 'note', text: 'Obrót' }), liveRange({ min: '-180', max: '180', step: '1', 'aria-label': 'Obrót' }, () => st.rot || 0, (v) => { st.rot = v; }));
  const under = el('input', { type: 'checkbox', id: 'underChk' });
  under.checked = !!st.under;
  under.addEventListener('change', () => mutate(() => { st.under = under.checked; }));
  g.append(el('label', { class: 'check', for: 'underChk' }, under, 'Pod zdjęciami i tekstem'));
  g.append(el('div', { class: 'row' },
    el('button', { type: 'button', class: 'btn btn-small', text: 'Duplikuj', onClick: () => { mutate(() => page.stickers.push({ ...st, x: Math.min(PAGE_W, st.x + 8), y: Math.min(PAGE_H, st.y + 8) })); selection = { kind: 'sticker', index: page.stickers.length - 1 }; renderStage(); renderPanel(); } }),
    el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Usuń', onClick: () => { mutate(() => page.stickers.splice(i, 1)); selection = null; renderStage(); renderPanel(); } }),
  ));
  return g;
}

let lastPanelSel = '';
function renderPanel() {
  const body = $('#body-page');
  body.innerHTML = '';
  // Nowe zaznaczenie → przewiń panel do góry, żeby było widać jego ustawienia
  const selKey = `${current}|${selection ? selection.kind + (selection.index ?? '') : ''}`;
  if (selection && selKey !== lastPanelSel) requestAnimationFrame(() => { body.scrollTop = 0; });
  lastPanelSel = selKey;
  if (current === 'cover') return renderCoverPanel(body);
  const page = pageAt(current);

  if (selection?.kind === 'slot' && page.slots[selection.index]?.photo) {
    const i = selection.index;
    body.append(cropControls(page.slots[i], () => { mutate(() => { page.slots[i] = null; }); selection = null; renderStage(); renderPanel(); renderTray(); }));
  }
  if (selection?.kind === 'sticker' && page.stickers[selection.index]) body.append(elementControls(page, selection.index));

  // Układ
  const lay = el('div', { class: 'layouts', role: 'group', 'aria-label': 'Układ strony' });
  for (const id of LAYOUT_ORDER) {
    const L = LAYOUTS[id];
    const mini = el('span', { class: 'mini', 'aria-hidden': 'true' });
    L.slots.forEach(([x, y, w, h]) => mini.append(el('i', { style: { left: `${x / PAGE_W * 100}%`, top: `${y / PAGE_H * 100}%`, width: `${w / PAGE_W * 100}%`, height: `${h / PAGE_H * 100}%` } })));
    if (id === 'text') [30, 42, 54].forEach((t) => mini.append(el('i', { style: { left: '20%', top: `${t}%`, width: '60%', height: '4%' } })));
    lay.append(el('button', {
      type: 'button', class: 'layout-btn', 'aria-pressed': String(page.layout === id),
      onClick: () => { mutate(() => { page.layout = id; page.slots = page.slots.slice(0, LAYOUTS[id].slots.length); }); selection = null; renderStage(); },
    }, mini, L.name));
  }
  body.append(group('Układ strony', lay));

  // Ramki zdjęć
  if (page.layout !== 'full' && page.layout !== 'text') {
    const fr = page.frame;
    const shapes = el('div', { class: 'seg', role: 'group', 'aria-label': 'Kształt zdjęć' });
    [['rect', 'Prostokąt'], ['rounded', 'Zaokrąglone'], ['oval', 'Owal']].forEach(([k, n]) => shapes.append(el('button', {
      type: 'button', 'aria-pressed': String(fr.shape === k), text: n, onClick: () => mutate(() => { fr.shape = k; }),
    })));
    const borders = el('div', { class: 'seg', role: 'group', 'aria-label': 'Obramowanie zdjęć' });
    [[0, 'Bez ramki'], [1.2, 'Cienka'], [3.5, 'Gruba']].forEach(([k, n]) => borders.append(el('button', {
      type: 'button', 'aria-pressed': String(fr.border === k), text: n, onClick: () => mutate(() => { fr.border = k; }),
    })));
    body.append(group('Zdjęcia na stronie', shapes, borders,
      fr.border > 0 ? swatchRow(FRAME_COLORS, fr.color, (c) => mutate(() => { fr.color = c; }), 'Kolor ramki') : null));
  }

  // Tekst
  const big = page.layout === 'text';
  const noCap = LAYOUTS[page.layout].noCaption;
  if (!noCap) {
    const max = big ? TEXT_MAX : CAPTION_MAX;
    const ta = el('textarea', { class: 'field', id: 'pageText', maxlength: String(max), rows: big ? '8' : '3' });
    ta.value = page.text;
    const counter = el('span', { class: 'counter', 'aria-live': 'polite' });
    const updCounter = () => {
      counter.textContent = `${ta.value.length} / ${max}`;
      counter.classList.toggle('bad', overflowPages.has(current));
      counter.textContent += overflowPages.has(current) ? ' – tekst się nie mieści, skróć go albo zmniejsz czcionkę' : '';
    };
    let before = null;
    ta.addEventListener('focus', () => { before = JSON.stringify(state); });
    ta.addEventListener('input', () => { page.text = ta.value; renderStage(); updCounter(); save(); });
    ta.addEventListener('blur', () => { if (before && JSON.stringify(state) !== before) { pushUndo(before); updateStripItem(current); } before = null; });
    updCounter();
    const sizes = el('div', { class: 'seg', role: 'group', 'aria-label': 'Wielkość tekstu' });
    [['S', 'Mały'], ['M', 'Średni'], ['L', 'Duży']].forEach(([k, n]) => sizes.append(el('button', {
      type: 'button', 'aria-pressed': String(page.textSize === k), text: n, onClick: () => mutate(() => { page.textSize = k; }),
    })));
    const fonts = el('div', { class: 'seg', role: 'group', 'aria-label': 'Czcionka' });
    [['sans', 'Zwykła'], ['display', 'Nagłówkowa']].forEach(([k, n]) => fonts.append(el('button', {
      type: 'button', 'aria-pressed': String(page.font === k), text: n, onClick: () => mutate(() => { page.font = k; }),
    })));
    body.append(el('div', { class: 'group' },
      el('label', { class: 'h', for: 'pageText', text: big ? 'Tekst na stronie' : 'Podpis pod zdjęciami' }),
      ta, counter, sizes, fonts,
      swatchRow(TEXT_COLORS, page.textColor, (c) => mutate(() => { page.textColor = c; }), 'Kolor tekstu'),
    ));
  }

  // Tło: kolor + wzór
  body.append(group('Tło strony',
    swatchRow(PAGE_BGS, page.bg, (c) => mutate(() => { page.bg = c; }), 'Kolor tła'),
    el('label', { class: 'note', text: 'Wzór' }),
    patternPicker(page.pattern, page.bg, page.patternColor, (id) => mutate(() => { page.pattern = id; }), 'Wzór tła'),
    page.pattern !== 'none' ? swatchRow(SHAPE_COLORS, page.patternColor, (c) => mutate(() => { page.patternColor = c; }), 'Kolor wzoru') : null,
  ));

  body.append(group('Strona',
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn btn-small', text: 'Wyczyść stronę', onClick: () => { mutate(() => { state.pages[current] = { ...newPage(), id: page.id }; }); selection = null; renderStage(); renderTray(); } }),
      el('button', { type: 'button', class: 'btn btn-small', text: 'Tło na wszystkie strony', onClick: () => mutate(() => { state.pages.forEach((p) => { p.bg = page.bg; p.pattern = page.pattern; p.patternColor = page.patternColor; }); }, { full: true }) }),
      el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień z następną', disabled: current >= state.pages.length - 1, onClick: () => swapPages(current, current + 1) }),
      el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień z poprzednią', disabled: current === 0, onClick: () => swapPages(current, current - 1) }),
    ),
  ));
}

function swapPages(a, b) {
  if (b < 0 || b >= state.pages.length) return;
  mutate(() => { [state.pages[a], state.pages[b]] = [state.pages[b], state.pages[a]]; }, { full: true });
  goTo(b);
}

function renderCoverPanel(body) {
  const c = state.cover;
  const cen = c.center;
  if (selection?.kind === 'cover' && cen.mode === 'photo' && cen.photo?.photo) {
    body.append(cropControls(cen.photo, () => { mutate(() => { cen.photo = null; }); selection = null; renderStage(); renderPanel(); renderTray(); }));
  }

  const dest = el('select', { class: 'field', id: 'destSel' });
  Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1], 'pl')).forEach(([code, name]) => dest.append(el('option', { value: code, text: name, selected: code === state.dest })));
  dest.addEventListener('change', () => mutate(() => {
    state.dest = dest.value;
    if (c.titleAuto) c.title = COUNTRIES[dest.value].toUpperCase();
  }, { full: true }));

  const title = el('input', { class: 'field', id: 'coverTitle', maxlength: '28', value: c.title });
  let tb = null;
  title.addEventListener('focus', () => { tb = JSON.stringify(state); });
  title.addEventListener('input', () => { c.title = title.value.toUpperCase(); c.titleAuto = false; renderStage(); save(); });
  title.addEventListener('blur', () => { if (tb && JSON.stringify(state) !== tb) { pushUndo(tb); updateStripItem('cover'); updateHeader(); } tb = null; });

  const year = el('input', { class: 'field', id: 'coverYear', inputmode: 'numeric', maxlength: '9', value: c.year, style: { maxWidth: '160px' } });
  let yb = null;
  year.addEventListener('focus', () => { yb = JSON.stringify(state); });
  year.addEventListener('input', () => { c.year = year.value.replace(/[^0-9–\-]/g, '').slice(0, 9); renderStage(); save(); });
  year.addEventListener('blur', () => { year.value = c.year; if (yb && JSON.stringify(state) !== yb) { pushUndo(yb); updateStripItem('cover'); updateHeader(); } yb = null; });

  const pages = el('select', { class: 'field', id: 'pageCount', style: { maxWidth: '160px' } });
  for (let n = MIN_PAGES; n <= MAX_PAGES; n += 2) pages.append(el('option', { value: String(n), text: `${n} stron`, selected: n === state.pages.length }));
  pages.addEventListener('change', () => changePageCount(+pages.value, pages));

  // Środek okładki
  const modes = el('div', { class: 'seg', role: 'group', 'aria-label': 'Co na środku okładki' });
  [['none', 'Nic'], ['photo', 'Zdjęcie'], ['graphic', 'Grafika']].forEach(([k, n]) => modes.append(el('button', {
    type: 'button', 'aria-pressed': String(cen.mode === k), text: n, onClick: () => mutate(() => { cen.mode = k; }),
  })));
  const shapes = el('div', { class: 'seg', role: 'group', 'aria-label': 'Kształt pola' });
  [['square', 'Kwadrat'], ['rounded', 'Zaokrąglony'], ['circle', 'Koło'], ['arch', 'Łuk']].forEach(([k, n]) => shapes.append(el('button', {
    type: 'button', 'aria-pressed': String(cen.shape === k), text: n, onClick: () => mutate(() => { cen.shape = k; }),
  })));
  const centerGroup = group('Środek okładki', modes);
  if (cen.mode !== 'none') {
    centerGroup.append(shapes, el('label', { class: 'note', text: 'Wielkość' }),
      liveRange({ min: '80', max: '170', step: '1', 'aria-label': 'Wielkość pola na środku' }, () => cen.size, (v) => { cen.size = v; }));
  }
  if (cen.mode === 'photo') {
    centerGroup.append(el('p', { class: 'note', text: 'Kliknij pole na okładce albo zdjęcie w zakładce Zdjęcia. Kadr ustawisz, przeciągając zdjęcie.' }),
      cen.photo?.photo
        ? el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Usuń zdjęcie', onClick: () => { mutate(() => { cen.photo = null; }); selection = null; renderStage(); renderPanel(); renderTray(); } })
        : el('button', { type: 'button', class: 'btn btn-small', text: 'Dodaj zdjęcie', onClick: () => onEmptySlot('cover') }));
  }
  if (cen.mode === 'graphic') {
    const grid = el('div', { class: 'graphics', id: 'centerGraphics', role: 'group', 'aria-label': 'Grafiki' });
    stickerList.forEach((name) => grid.append(el('button', {
      type: 'button', 'aria-pressed': String(cen.graphic === name), 'aria-label': `Grafika ${name}`,
      onClick: () => mutate(() => { cen.graphic = name; }),
    }, el('img', { src: STICKER_BASE + name + '.png', alt: '', loading: 'lazy' }))));
    centerGroup.append(el('p', { class: 'note', text: 'Wybierz grafikę:' }), grid);
  }

  body.append(
    el('div', { class: 'group' }, el('label', { class: 'h', for: 'destSel', text: 'Kierunek podróży' }), dest),
    el('div', { class: 'group' }, el('label', { class: 'h', for: 'coverTitle', text: 'Tytuł na okładce' }), title,
      el('p', { class: 'note', text: 'Domyślnie nazwa kraju. Możesz wpisać np. miasto albo „Wakacje”.' })),
    el('div', { class: 'group' }, el('label', { class: 'h', for: 'coverYear', text: 'Rok (pod tytułem, po prawej)' }), year),
    group('Kolor tytułu', swatchRow(TEXT_COLORS, c.titleColor, (v) => mutate(() => { c.titleColor = v; }), 'Kolor tytułu')),
    group('Kolor roku', swatchRow(TEXT_COLORS, c.yearColor, (v) => mutate(() => { c.yearColor = v; }), 'Kolor roku')),
    centerGroup,
    group('Tło okładki',
      swatchRow(COVER_COLORS, c.bg, (v) => mutate(() => { c.bg = v; }), 'Kolor okładki'),
      el('label', { class: 'note', text: 'Wzór' }),
      patternPicker(c.pattern, c.bg, c.patternColor, (id) => mutate(() => { c.pattern = id; }), 'Wzór okładki'),
      c.pattern !== 'none' ? swatchRow(['#FFFFFF', ...SHAPE_COLORS], c.patternColor, (v) => mutate(() => { c.patternColor = v; }), 'Kolor wzoru') : null),
    el('div', { class: 'group' }, el('label', { class: 'h', for: 'pageCount', text: 'Liczba stron' }), pages,
      el('p', { class: 'note', text: `Grzbiet okładki: ${spineMm(state.pages.length)} mm. Okładka: ${coverW(state.pages.length)} × ${COVER_H} mm, strona: ${PAGE_W} × ${PAGE_H} mm.` })),
  );
}

function pageHasContent(p) {
  return p.text || p.stickers.length || p.slots.some((s) => s && s.photo);
}

function changePageCount(n, select) {
  const cur = state.pages.length;
  if (n === cur) return;
  if (n < cur) {
    const lost = state.pages.slice(n).filter(pageHasContent).length;
    if (lost) {
      return confirmModal('Usunąć strony?', `Ostatnie ${cur - n} stron zostanie usuniętych, w tym ${lost} z zawartością.`, 'Usuń strony', () => {
        mutate(() => { state.pages = state.pages.slice(0, n); }, { full: true });
      }, () => { select.value = String(cur); });
    }
    mutate(() => { state.pages = state.pages.slice(0, n); }, { full: true });
  } else {
    mutate(() => { while (state.pages.length < n) state.pages.push(newPage()); }, { full: true });
  }
}

// ── Zdjęcia: wgrywanie i lista ───────────────────────────────────────────────
let pendingSlot = null;

async function uploadFiles(files) {
  const status = $('#uploadStatus');
  const added = [];
  let i = 0;
  for (const f of files) {
    i++;
    status.textContent = `Przetwarzam ${i} z ${files.length}…`;
    try {
      added.push(await processFile(f));
    } catch (e) {
      console.error(e);
      toast(`Nie udało się wczytać pliku ${f.name}. Zapisz go jako JPG i spróbuj ponownie.`);
    }
  }
  status.textContent = added.length ? `Dodano ${added.length} zdj.` : '';
  if (added.length) {
    const before = JSON.stringify(state);
    state.photos.push(...added);
    pushUndo(before);
    save();
    renderTray();
  }
  return added;
}

function usageCount() {
  const m = new Map();
  const add = (s) => { if (s && s.photo) m.set(s.photo, (m.get(s.photo) || 0) + 1); };
  state.pages.forEach((p) => p.slots.forEach(add));
  add(state.cover.center.photo);
  return m;
}

function renderTray() {
  const tray = $('#tray');
  tray.innerHTML = '';
  const used = usageCount();
  if (!state.photos.length) {
    tray.append(el('p', { class: 'note', style: { gridColumn: '1 / -1', fontSize: '13px', color: 'var(--ink-2)' }, text: 'Nie masz jeszcze zdjęć. Wgraj je powyżej.' }));
    return;
  }
  state.photos.forEach((p, idx) => {
    const url = viewUrls.get(p.id);
    const n = used.get(p.id) || 0;
    const b = el('button', {
      type: 'button', class: 'tray-item', draggable: 'true', 'aria-label': `Zdjęcie ${idx + 1}${n ? ', użyte' : ''}`, title: p.name,
      onClick: () => placeFromTray(p.id),
    }, url ? el('img', { src: url, alt: '' }) : null, n ? el('span', { class: 'used', text: n > 1 ? `użyte ×${n}` : 'użyte' }) : null);
    b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/pt-photo', p.id); e.dataTransfer.effectAllowed = 'copy'; });
    tray.append(b);
  });
}

// ── Naklejki ─────────────────────────────────────────────────────────────────
let stickerList = [];
async function renderStickers() {
  const shapes = $('#shapeGrid');
  SHAPE_ORDER.forEach((id) => {
    const icon = el('span', { 'aria-hidden': 'true' });
    icon.innerHTML = shapeSvg(id, '#E3A9A4');
    if (id === 'line') icon.innerHTML = `<svg viewBox='0 0 100 100' style='width:100%;height:100%'><rect y='46' width='100' height='8' fill='#E3A9A4'/></svg>`;
    shapes.append(el('button', { type: 'button', class: 'shape-btn', 'aria-label': `Dodaj kształt: ${SHAPES[id].name}`, onClick: () => addShape(id) }, icon, SHAPES[id].name));
  });
  const grid = $('#stickerGrid');
  try {
    stickerList = await (await fetch(API_BASE + '/store/stickers.json')).json();
  } catch {
    grid.append(el('p', { class: 'note', text: 'Nie udało się wczytać naklejek.' }));
    return;
  }
  stickerList.forEach((name) => grid.append(el('button', {
    type: 'button', class: 'sticker-btn', 'aria-label': `Naklejka ${name}`,
    onClick: () => addSticker(name),
  }, el('img', { src: STICKER_BASE + name + '.png', alt: '', loading: 'lazy' }))));
  if (state && current === 'cover') renderPanel();
}

function addSticker(name) {
  if (current === 'cover') { toast('Naklejki i kształty dodajesz na strony środkowe. Na okładce użyj pola „Środek okładki”.'); return; }
  const page = pageAt(current);
  mutate(() => page.stickers.push({ src: name, x: PAGE_W / 2, y: PAGE_H / 2, w: 40, rot: 0 }));
  selection = { kind: 'sticker', index: page.stickers.length - 1 };
  renderStage(); renderPanel();
}

function addShape(type) {
  if (current === 'cover') { toast('Naklejki i kształty dodajesz na strony środkowe. Na okładce użyj pola „Środek okładki”.'); return; }
  const page = pageAt(current);
  const S = SHAPES[type];
  mutate(() => page.stickers.push({ kind: 'shape', shape: type, color: '#F2BED7', x: PAGE_W / 2, y: PAGE_H / 2, w: S.w || 60, h: S.h || 60, rot: 0, opacity: 100, under: false }));
  selection = { kind: 'sticker', index: page.stickers.length - 1 };
  showTab('page');
  renderStage(); renderPanel();
}

// ── Okna, komunikaty ─────────────────────────────────────────────────────────
let toastTimer = null;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = el('div', { class: 'toast', role: 'status', text: msg });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 4000);
}

function modal(build) {
  const root = $('#modalRoot');
  const prevFocus = document.activeElement;
  const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  const back = el('div', { class: 'modal-back', onClick: (e) => { if (e.target === back) close(); } }, box);
  build(box, close);
  root.innerHTML = '';
  root.append(back);
  document.addEventListener('keydown', onKey);
  (box.querySelector('.btn-primary') || box.querySelector('button'))?.focus();
  return close;
}

function confirmModal(title, text, okText, onOk, onCancel) {
  modal((box, close) => {
    box.setAttribute('aria-label', title);
    box.append(el('h2', { text: title }), el('p', { text }), el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn', text: 'Anuluj', onClick: () => { close(); onCancel?.(); } }),
      el('button', { type: 'button', class: 'btn btn-primary', text: okText, onClick: () => { close(); onOk(); } }),
    ));
  });
}

// ── Sprawdzenie projektu przed PDF / koszykiem ───────────────────────────────
function collectIssues() {
  measureAllOverflow();
  renderStrip();
  const empty = [], lowres = [], overflow = [...overflowPages].map((i) => i + 1), blank = [];
  state.pages.forEach((p, i) => {
    const rects = slotRects(p);
    let filled = 0;
    rects.forEach((r, j) => {
      const s = p.slots[j];
      if (!s || !photoMeta(s.photo)) { empty.push(i + 1); return; }
      filled++;
      const pl = placement(s, r[2], r[3]);
      if (pl && pl.dpi < LOWRES_DPI) lowres.push(i + 1);
    });
    if (!filled && !p.text && !p.stickers.length) blank.push(i + 1);
  });
  const uniq = (a) => [...new Set(a)];
  return { empty: uniq(empty), lowres: uniq(lowres), overflow: uniq(overflow), blank: uniq(blank) };
}

function issuesModal(issues, okText, onOk) {
  const pagesList = (a) => (a.length > 12 ? a.slice(0, 12).join(', ') + '…' : a.join(', '));
  const items = [];
  if (issues.blank.length) items.push(`Puste strony: ${pagesList(issues.blank)}`);
  const partly = issues.empty.filter((p) => !issues.blank.includes(p));
  if (partly.length) items.push(`Wolne miejsca na zdjęcia (wydrukują się jako puste): str. ${pagesList(partly)}`);
  if (issues.lowres.length) items.push(`Zdjęcia w słabej jakości: str. ${pagesList(issues.lowres)}`);
  if (issues.overflow.length) items.push(`Tekst się nie mieści i zostanie ucięty: str. ${pagesList(issues.overflow)}`);
  if (!items.length) return onOk();
  modal((box, close) => {
    box.setAttribute('aria-label', 'Sprawdź album');
    box.append(
      el('h2', { text: 'Sprawdź album przed wydrukiem' }),
      el('ul', {}, items.map((t) => el('li', { text: t }))),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', text: 'Wróć do edycji', onClick: close }),
        el('button', { type: 'button', class: 'btn btn-primary', text: okText, onClick: () => { close(); onOk(); } }),
      ),
    );
  });
}

// ── Podgląd całego albumu ────────────────────────────────────────────────────
function openPreview() {
  const prevFocus = document.activeElement;
  const body = el('div', { class: 'preview-body' });
  const closeBtn = el('button', { type: 'button', class: 'btn', text: 'Zamknij podgląd' });
  const wrap = el('div', { class: 'preview-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Podgląd albumu' },
    el('div', { class: 'preview-head' }, el('h2', { text: `Podgląd: ${state.cover.title} ${state.cover.year}` }), closeBtn), body);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey);

  const maxW = Math.min(1100, window.innerWidth - 40);
  const holder = (key, k) => {
    const [w, h] = pageSizeMm(key);
    const ph = el('div', { class: 'page-holder', style: { width: `${w * k}px`, height: `${h * k}px` } });
    const sc = el('div', { class: 'scaler', style: { transform: `scale(${k / MM_PX})` } });
    sc.append(buildPage(key, { mode: 'view' }));
    ph.append(sc);
    return ph;
  };
  body.append(holder('cover', maxW / coverW(state.pages.length)), el('span', { class: 'spread-label', text: 'Okładka (tył, grzbiet, przód)' }));
  // Strony jak w książce: 1 po prawej, potem pary 2–3, 4–5…
  const k = Math.min(maxW / (2 * PAGE_W), 2.2);
  const n = state.pages.length;
  const blank = () => el('div', { style: { width: `${PAGE_W * k}px`, height: `${PAGE_H * k}px`, background: '#fff' } });
  body.append(el('div', { class: 'spread' }, blank(), holder(0, k)), el('span', { class: 'spread-label', text: 'Strona 1' }));
  for (let i = 1; i < n; i += 2) {
    const right = i + 1 < n ? holder(i + 1, k) : blank();
    body.append(el('div', { class: 'spread' }, holder(i, k), right),
      el('span', { class: 'spread-label', text: i + 1 < n ? `Strony ${i + 1}–${i + 2}` : `Strona ${i + 1}` }));
  }
  document.body.append(wrap);
  closeBtn.focus();
}

// ── PDF do druku ─────────────────────────────────────────────────────────────
const fullBitmaps = new Map();
async function fullBitmap(id) {
  if (fullBitmaps.has(id)) return fullBitmaps.get(id);
  const rec = await db.get(id);
  const bmp = await createImageBitmap(rec.full);
  fullBitmaps.set(id, bmp);
  return bmp;
}

// Wycina widoczny fragment zdjęcia w rozdzielczości PRINT_DPI
async function cropForPrint(slot, w, h) {
  const pl = placement(slot, w, h);
  const bmp = await fullBitmap(slot.photo);
  const f = bmp.width / pl.meta.w; // gdyby oryginał miał inny rozmiar niż meta
  const sx = (-pl.left / pl.s) * f, sy = (-pl.top / pl.s) * f;
  const sw = (w / pl.s) * f, sh = (h / pl.s) * f;
  const outW = Math.max(1, Math.round(Math.min(sw, (w / 25.4) * PRINT_DPI)));
  const outH = Math.max(1, Math.round(outW * h / w));
  const c = document.createElement('canvas');
  c.width = outW; c.height = outH;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, outW, outH);
  return c.toDataURL('image/jpeg', 0.88);
}

async function stickerDataUrl(name) {
  const blob = await (await fetch(STICKER_BASE + name + '.png')).blob();
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
}

// Czcionki wklejone do PDF jako base64 – serwer PDF nie musi niczego pobierać
async function embeddedFontCss() {
  const out = [];
  for (const f of FONT_FACES) {
    const blob = await (await fetch(API_BASE + '/store/fonts/' + f.file)).blob();
    const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    out.push(`@font-face{font-family:'${f.family}';font-weight:${f.weight};font-style:normal;src:url(${data}) format('woff2');unicode-range:${f.range};}`);
  }
  return out.join('\n');
}

async function buildPrintHtml(progress) {
  const printImgs = new Map();
  const printStickers = new Map();
  const jobs = [];
  const n = state.pages.length;
  const W = coverW(n);
  const cen = state.cover.center;
  if (cen.mode === 'photo' && cen.photo?.photo && photoMeta(cen.photo.photo)) {
    const b = coverCenterBox();
    jobs.push([cen.photo, b.w, b.h]);
  }
  if (cen.mode === 'graphic' && cen.graphic) printStickers.set(cen.graphic, await stickerDataUrl(cen.graphic));
  state.pages.forEach((p) => slotRects(p).forEach((r, j) => {
    const s = p.slots[j];
    if (s && photoMeta(s.photo)) jobs.push([s, r[2], r[3]]);
  }));
  let done = 0;
  for (const [s, w, h] of jobs) {
    printImgs.set(s, await cropForPrint(s, w, h));
    progress(`Przygotowuję zdjęcia: ${++done} z ${jobs.length}`);
  }
  for (const p of state.pages) for (const st of p.stickers) {
    if (st.kind !== 'shape' && !printStickers.has(st.src)) printStickers.set(st.src, await stickerDataUrl(st.src));
  }
  fullBitmaps.forEach((b) => b.close?.());
  fullBitmaps.clear();

  const opts = { mode: 'print', printImgs, printStickers };
  const parts = [];
  const cover = buildCover(opts);
  cover.classList.add('cover-page');
  parts.push(cover.outerHTML);
  const blankPage = `<div class="pg" style="width:${PAGE_W}mm;height:${PAGE_H}mm;background:#fff"></div>`;
  for (let i = 0; i < ENDPAPER_PAGES; i++) parts.push(blankPage);
  state.pages.forEach((p, i) => parts.push(buildInterior(p, i, opts).outerHTML));
  for (let i = 0; i < ENDPAPER_PAGES; i++) parts.push(blankPage);

  const css = `
@page { size: ${PAGE_W}mm ${PAGE_H}mm; margin: 0; }
@page cover { size: ${W}mm ${COVER_H}mm; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pg { position: relative; overflow: hidden; break-after: page; page-break-after: always; }
.pg:last-child { break-after: auto; page-break-after: auto; }
.cover-page { page: cover; }
.pg .slot { position: absolute; overflow: hidden; }
.pg .slot img { position: absolute; display: block; }
.pg .caption { position: absolute; display: flex; align-items: center; justify-content: center; text-align: center; overflow: hidden; line-height: 1.3; white-space: pre-wrap; overflow-wrap: anywhere; }
.pg .sticker { position: absolute; }
.pg .sticker img { width: 100%; height: 100%; object-fit: contain; display: block; }
.pg .frame { position: absolute; inset: 0; }
.pg .cover-head { position: absolute; display: flex; flex-direction: column; align-items: flex-end; }
.pg .cover-title { font-family: Anton, sans-serif; line-height: .95; text-transform: uppercase; overflow-wrap: anywhere; }
.pg .cover-year { font-family: Anton, sans-serif; line-height: 1; }
.pg .spine-text { position: absolute; font-family: Anton, sans-serif; white-space: nowrap; text-transform: uppercase; display: flex; align-items: center; justify-content: center; }`;
  const fontCss = await embeddedFontCss();
  return `<!doctype html><html><head><meta charset="utf-8">
<style>${fontCss}${css}</style></head><body>${parts.join('\n')}</body></html>`;
}

async function generatePdf() {
  let closeModal;
  const msg = el('p', { text: 'Przygotowuję album…', 'aria-live': 'polite' });
  closeModal = modal((box) => { box.setAttribute('aria-label', 'Tworzenie PDF'); box.append(el('h2', { text: 'Tworzę PDF do druku' }), msg); });
  try {
    const html = await buildPrintHtml((t) => { msg.textContent = t; });
    const mb = html.length / 1024 / 1024;
    if (mb > 49) throw new Error(`Album ma ${mb.toFixed(0)} MB, a limit serwera to 50 MB. Usuń część zdjęć albo podziel album.`);
    msg.textContent = `Wysyłam do serwera (${mb.toFixed(1)} MB) i składam PDF… to może potrwać do minuty.`;
    const res = await fetch(API_BASE + '/api/generate-pdf', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.fileUrl) throw new Error(json.error || `Serwer odpowiedział błędem ${res.status}`);
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'PDF gotowy');
      box.append(el('h2', { text: 'PDF gotowy' }), el('p', { text: 'Plik ma okładkę i wszystkie strony w wymiarach do druku.' }),
        el('div', { class: 'actions' },
          el('button', { type: 'button', class: 'btn', text: 'Zamknij', onClick: close }),
          el('a', { class: 'btn btn-primary', href: json.fileUrl, target: '_blank', rel: 'noopener', text: 'Otwórz PDF' })));
    });
  } catch (e) {
    console.error(e);
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'Błąd');
      box.append(el('h2', { text: 'Nie udało się utworzyć PDF' }), el('p', { text: e.message }),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-primary', text: 'Zamknij', onClick: close })));
    });
  }
}

// ── Koszyk (na razie tylko zapis w przeglądarce) ─────────────────────────────
function addToCart() {
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { cart = []; }
  const item = { albumId: state.id, dest: state.dest, title: state.cover.title, year: state.cover.year, color: state.cover.bg, pages: state.pages.length, addedAt: Date.now() };
  const i = cart.findIndex((x) => x.albumId === state.id);
  if (i >= 0) cart[i] = item; else cart.push(item);
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  modal((box, close) => {
    box.setAttribute('aria-label', 'Dodano do koszyka');
    box.append(el('h2', { text: 'Dodano do koszyka' }),
      el('p', { text: `Album ${state.cover.title} ${state.cover.year}, ${state.pages.length} stron. Projekt dalej zapisuje się w przeglądarce, więc możesz go jeszcze poprawić.` }),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', text: 'Wróć do edycji', onClick: close }),
        el('a', { class: 'btn btn-primary', href: '/koszyk', text: 'Przejdź do koszyka' })));
  });
}

// ── Nagłówek, klawiatura, start ──────────────────────────────────────────────
function updateHeader() {
  $('#albumTitle').textContent = `${state.cover.title || COUNTRIES[state.dest]} ${state.cover.year}`.trim();
  const filled = state.pages.filter(pageHasContent).length;
  $('#albumInfo').textContent = `${state.pages.length} stron, ${filled} z zawartością`;
  document.title = `${$('#albumTitle').textContent} – edytor PatternTo`;
}

function onKeyDown(e) {
  if ($('#modalRoot').children.length || document.querySelector('.preview-back')) return;
  const typing = e.target.closest('input, textarea, select, [contenteditable]');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
  if (typing) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); goTo(current === 'cover' ? 0 : current + 1); }
  if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(current === 0 ? 'cover' : current === 'cover' ? 'cover' : current - 1); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selection && current !== 'cover') {
    const page = pageAt(current);
    e.preventDefault();
    if (selection.kind === 'sticker') mutate(() => page.stickers.splice(selection.index, 1));
    else if (selection.kind === 'slot') mutate(() => { page.slots[selection.index] = null; });
    selection = null; renderStage(); renderPanel(); renderTray();
  }
  if (e.key === 'Escape' && selection) { selection = null; renderStage(); renderPanel(); }
}

async function startFresh(dest, pages) {
  await db.clear().catch(() => {});
  viewUrls.forEach((u) => URL.revokeObjectURL(u));
  viewUrls.clear();
  state = newAlbum(dest, pages);
  undoStack = []; redoStack = [];
  current = 'cover';
  boot();
  save();
}

function boot() {
  measureAllOverflow();
  renderStrip();
  renderStage();
  renderPanel();
  renderTray();
  updateHeader();
  updateUndoButtons();
  setStatus('Zapisano w przeglądarce');
  // Po wczytaniu czcionek teksty mają inną szerokość – sprawdź jeszcze raz
  document.fonts?.ready.then(() => { measureAllOverflow(); renderStrip(); renderStage(); });
}

async function init() {
  const params = new URLSearchParams(location.search);
  const qDest = (params.get('kraj') || '').toUpperCase();
  const qPages = parseInt(params.get('strony') || '', 10);
  const wantDest = COUNTRIES[qDest] ? qDest : null;
  const wantPages = Number.isFinite(qPages) ? clamp(qPages - (qPages % 2), MIN_PAGES, MAX_PAGES) : null;

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { saved = null; }

  // Wczytaj podglądy zdjęć zapisanego projektu
  if (saved?.photos?.length) {
    await Promise.all(saved.photos.map((p) => loadViewUrl(p.id).catch(() => null)));
    saved.photos = saved.photos.filter((p) => viewUrls.has(p.id));
  }

  if (saved) normalize(saved);
  const differs = saved && ((wantDest && wantDest !== saved.dest) || (wantPages && wantPages !== saved.pages.length));
  if (!saved) {
    state = newAlbum(wantDest || 'GR', wantPages || 40);
    boot(); save();
  } else if (differs) {
    state = saved;
    boot();
    const name = `${saved.cover.title} ${saved.cover.year}, ${saved.pages.length} stron`;
    modal((box, close) => {
      box.setAttribute('aria-label', 'Zapisany projekt');
      box.append(el('h2', { text: 'Masz zapisany projekt' }),
        el('p', { text: `W tej przeglądarce jest już album „${name}”. Kontynuować go czy zacząć nowy (${COUNTRIES[wantDest || saved.dest]}, ${wantPages || saved.pages.length} stron)? Nowy projekt usunie stary razem ze zdjęciami.` }),
        el('div', { class: 'actions' },
          el('button', { type: 'button', class: 'btn', text: 'Zacznij nowy', onClick: () => { close(); startFresh(wantDest || saved.dest, wantPages || saved.pages.length); } }),
          el('button', { type: 'button', class: 'btn btn-primary', text: 'Kontynuuj zapisany', onClick: close })));
    });
  } else {
    state = saved;
    boot();
  }
  history.replaceState(null, '', location.pathname);
}

// Zdarzenia stałych elementów
$('#undoBtn').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redo);
$('#prevBtn').addEventListener('click', () => goTo(current === 0 ? 'cover' : current - 1));
$('#nextBtn').addEventListener('click', () => goTo(current === 'cover' ? 0 : current + 1));
$('#previewBtn').addEventListener('click', openPreview);
$('#pdfBtn').addEventListener('click', () => issuesModal(collectIssues(), 'Twórz PDF mimo to', generatePdf));
$('#cartBtn').addEventListener('click', () => issuesModal(collectIssues(), 'Dodaj mimo to', addToCart));
for (const t of ['page', 'photos', 'stickers']) $(`#tab-${t}`).addEventListener('click', () => showTab(t));
$('#fileInput').addEventListener('change', async (e) => { const files = [...e.target.files]; e.target.value = ''; await uploadFiles(files); });
$('#slotFileInput').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  const added = await uploadFiles(files);
  if (added[0] && pendingSlot != null) assignPhoto(pendingSlot, added[0].id);
  pendingSlot = null;
});
const dz = $('#dropzone');
dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
dz.addEventListener('dragleave', () => dz.classList.remove('over'));
dz.addEventListener('drop', (e) => {
  e.preventDefault(); dz.classList.remove('over');
  const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  if (files.length) uploadFiles(files);
});
document.addEventListener('keydown', onKeyDown);
let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && renderStage(), 150); });

renderStickers();
init();
})();
