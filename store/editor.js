/* PatternTo – edytor albumu (wersja 2: wszystko jest elementem)
 *
 * Każda rzecz na stronie to element: ramka na zdjęcie, tekst, kształt, naklejka.
 * Element można przesuwać, zmieniać mu rozmiar i proporcje uchwytami, obracać,
 * przenosić wyżej/niżej. Tekst edytuje się bezpośrednio na stronie.
 *
 * Wymiary druku (zgodne z szablonami Gelato):
 *   - strona środkowa: 216 × 286 mm
 *   - okładka (tył + grzbiet + przód): (472 + grzbiet) × 326 mm
 *
 * Kierunek i liczba stron przychodzą ze strony głównej (?kraj=GR&strony=40).
 * Projekt zapisuje się w przeglądarce: stan w localStorage, zdjęcia w IndexedDB.
 * Wzory okładki i grafiki na okładkę: pliki w assets/wzory i assets/okladki.
 */
(() => {
'use strict';

// ── Konfiguracja ──────────────────────────────────────────────────────────────
const PAGE_W = 216;
const PAGE_H = 286;
const COVER_H = 326;
const COVER_WRAP = 20;
const YEAR_SIZE = 20;            // rozmiar roku na gotowych okładkach          // zawinięcie okładki na każdej krawędzi (mm)
const MIN_PAGES = 30; // minimum Gelato dla twardej oprawy
const MAX_PAGES = 100;
const ENDPAPER_PAGES = 1;       // puste wyklejki na początku i na końcu PDF – zgodnie ze specyfikacją Gelato (okładka, wyklejka, środek, wyklejka)
const PRINT_DPI = 200;
const LOWRES_DPI = 150;
const API_BASE = window.PATTERNTO_API || '';
const STORAGE_KEY = 'pt-album-v2';
const CART_KEY = 'pt-cart-v1';
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const FONT_FILES = [
  ['Anton', 400, 'anton-latin-400-normal.woff2', LATIN], ['Anton', 400, 'anton-latin-ext-400-normal.woff2', LATIN_EXT],
  ['DM Sans', 400, 'dm-sans-latin-400-normal.woff2', LATIN], ['DM Sans', 400, 'dm-sans-latin-ext-400-normal.woff2', LATIN_EXT],
  ['DM Sans', 700, 'dm-sans-latin-700-normal.woff2', LATIN], ['DM Sans', 700, 'dm-sans-latin-ext-700-normal.woff2', LATIN_EXT],
  ['Caveat', 600, 'caveat-latin-600-normal.woff2', LATIN], ['Caveat', 600, 'caveat-latin-ext-600-normal.woff2', LATIN_EXT],
  ['Playfair Display', 700, 'playfair-display-latin-700-normal.woff2', LATIN], ['Playfair Display', 700, 'playfair-display-latin-ext-700-normal.woff2', LATIN_EXT],
  ['Pacifico', 400, 'pacifico-latin-400-normal.woff2', LATIN], ['Pacifico', 400, 'pacifico-latin-ext-400-normal.woff2', LATIN_EXT],
  ['Lilita One', 400, 'lilita-one-latin-400-normal.woff2', LATIN], ['Lilita One', 400, 'lilita-one-latin-ext-400-normal.woff2', LATIN_EXT],
  ['Syne', 800, 'syne-latin-800-normal.woff2', LATIN], ['Syne', 800, 'syne-latin-ext-800-normal.woff2', LATIN_EXT],
  ['Rammetto One', 400, 'rammetto-one-latin-400-normal.woff2', LATIN], ['Rammetto One', 400, 'rammetto-one-latin-ext-400-normal.woff2', LATIN_EXT],
  ['DM Serif Display', 400, 'dm-serif-display-latin-400-normal.woff2', LATIN], ['DM Serif Display', 400, 'dm-serif-display-latin-ext-400-normal.woff2', LATIN_EXT],
  ['Abril Fatface', 400, 'abril-fatface-latin-400-normal.woff2', LATIN], ['Abril Fatface', 400, 'abril-fatface-latin-ext-400-normal.woff2', LATIN_EXT],
];

// Grubość grzbietu (mm) według szablonów okładki z Gelato dla tego produktu (szer. okładki = 472 + grzbiet).
// Zmierzone na szablonach Gelato: 30–58 str. → 6 mm; 60–78 → 9; 80–100 → 11 (skoki, nie co 2 strony).
const SPINE_STEPS = [[58, 6], [78, 9], [100, 11]];   // [do ilu stron, grzbiet]
function spineMm(pages) {
  for (const [max, sp] of SPINE_STEPS) if (pages <= max) return sp;
  return SPINE_STEPS[SPINE_STEPS.length - 1][1];
}
const coverW = (pages) => 472 + spineMm(pages);

const COUNTRIES_OLD = {
  AL: 'Albania', AT: 'Austria', BA: 'Bośnia i Hercegowina', BE: 'Belgia', BG: 'Bułgaria', CH: 'Szwajcaria',
  CY: 'Cypr', CZ: 'Czechy', DE: 'Niemcy', DK: 'Dania', EE: 'Estonia', ES: 'Hiszpania', FI: 'Finlandia',
  FR: 'Francja', GB: 'Wielka Brytania', GR: 'Grecja', HR: 'Chorwacja', HU: 'Węgry', IE: 'Irlandia',
  IS: 'Islandia', IT: 'Włochy', LT: 'Litwa', LU: 'Luksemburg', LV: 'Łotwa', MD: 'Mołdawia', ME: 'Czarnogóra',
  MK: 'Macedonia Północna', NL: 'Holandia', NO: 'Norwegia', PL: 'Polska', PT: 'Portugalia', RO: 'Rumunia',
  RS: 'Serbia', SE: 'Szwecja', SI: 'Słowenia', SK: 'Słowacja', TR: 'Turcja', UA: 'Ukraina', XK: 'Kosowo', GE: 'Gruzja',
  AD: 'Andora', BY: 'Białoruś', LI: 'Liechtenstein', MC: 'Monako', MT: 'Malta', RU: 'Rosja', SM: 'San Marino', VA: 'Watykan',
};
const COUNTRIES_EN_OLD = {
  AL: 'Albania', AT: 'Austria', BA: 'Bosnia and Herzegovina', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland',
  CY: 'Cyprus', CZ: 'Czech Republic', DE: 'Germany', DK: 'Denmark', EE: 'Estonia', ES: 'Spain', FI: 'Finland',
  FR: 'France', GB: 'United Kingdom', GR: 'Greece', HR: 'Croatia', HU: 'Hungary', IE: 'Ireland',
  IS: 'Iceland', IT: 'Italy', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', MD: 'Moldova', ME: 'Montenegro',
  MK: 'North Macedonia', NL: 'Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania',
  RS: 'Serbia', SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', TR: 'Turkey', UA: 'Ukraine', XK: 'Kosovo', GE: 'Georgia',
  AD: 'Andorra', BY: 'Belarus', LI: 'Liechtenstein', MC: 'Monaco', MT: 'Malta', RU: 'Russia', SM: 'San Marino', VA: 'Vatican',
};
// Baza krajów świata: store/kraje.js (window.PT_KRAJE = { kod: [PL, EN, kontynent, aliasy] }).
// Bez niej (stara strona w pamięci przeglądarki) zostaje dawna lista europejska.
const KRAJE = window.PT_KRAJE || Object.fromEntries(Object.keys(COUNTRIES_OLD).map((k) => [k, [COUNTRIES_OLD[k], COUNTRIES_EN_OLD[k], 'eu', []]]));
const COUNTRIES = Object.fromEntries(Object.entries(KRAJE).map(([k, v]) => [k, v[0]]));
const COUNTRIES_EN = Object.fromEntries(Object.entries(KRAJE).map(([k, v]) => [k, v[1]]));
// Napis na okładce i grzbiecie: po angielsku (domyślnie) albo po polsku – state.lang
const coverName = (dest = state.dest, lang = state.lang) => (lang === 'pl' ? COUNTRIES[dest] : COUNTRIES_EN[dest] || COUNTRIES[dest]);
// Miasto / region (np. Seville / Sewilla): duży napis na okładce i grzbiecie; nazwa kraju idzie do podpisu pod nim
const placeName = () => (state.place ? (state.lang === 'pl' ? state.place.pl : state.place.en) || state.place.en || state.place.pl : '');
const titleText = () => placeName() || coverName();
// Święta i okazje: okładki bez kraju (kod ZZ) – napis na okładce wpisuje klient
COUNTRIES.ZZ = 'Święta i okazje'; COUNTRIES_EN.ZZ = 'Occasion';
const isOcc = () => !!state && state.dest === 'ZZ';
const albumLabel = () => (isOcc() ? titleText() : COUNTRIES[state.dest]);
const COVER_COLORS = ['#F2BCC9', '#CFE0C8', '#F8D5BE', '#CFE4F2', '#E3D3EE', '#F7EBB5', '#F2C4C4', '#E9DCCB'];
const PALETTE = ['#FFFFFF', '#FBF6EF', '#F6D1DA', '#F2C4C4', '#F8D5BE', '#F7EBB5', '#D3EBD5', '#CFE0C8', '#CFE4F2', '#D6D8F2', '#E3D3EE', '#E9DCCB', '#8A7F7A', '#45332E'];
// Pełna paleta: 12 odcieni × 5 jasności + szarości
const hsl = (h, s, l) => { s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))).toString(16).padStart(2, '0'); return `#${f(0)}${f(8)}${f(4)}`.toUpperCase(); };
const FULL_PALETTE = [[94, 70], [88, 65], [78, 55], [62, 50], [42, 45]].flatMap(([l, sat]) => [350, 15, 30, 45, 60, 90, 140, 175, 200, 225, 260, 290].map((h) => hsl(h, sat, l)))
  .concat(['#FFFFFF', '#F2F0EE', '#D9D4D0', '#B3ACA7', '#8A7F7A', '#6E5A53', '#5A4A44', '#45332E', '#2E2220', '#1E1716', '#111111', '#000000']);
const FONTS = {
  sans: { name: 'Zwykła', css: "'DM Sans', sans-serif", family: 'DM Sans', weight: 400 },
  display: { name: 'Nagłówkowa', css: 'Anton, sans-serif', family: 'Anton', weight: 400 },
  serif: { name: 'Elegancka', css: "'Playfair Display', serif", family: 'Playfair Display', weight: 700 },
  hand: { name: 'Odręczna', css: 'Caveat, cursive', family: 'Caveat', weight: 600 },
  retro: { name: 'Retro', css: 'Pacifico, cursive', family: 'Pacifico', weight: 400 },
  block: { name: 'Blokowa', css: "'Lilita One', sans-serif", family: 'Lilita One', weight: 400 },
  syne: { name: 'Szeroka', css: "'Syne', sans-serif", family: 'Syne', weight: 800 },
  rammetto: { name: 'Gruba', css: "'Rammetto One', sans-serif", family: 'Rammetto One', weight: 400 },
  dmserif: { name: 'Szeryfowa', css: "'DM Serif Display', serif", family: 'DM Serif Display', weight: 400 },
  abril: { name: 'Kontrastowa', css: "'Abril Fatface', serif", family: 'Abril Fatface', weight: 400 },
};
const fontOf = (k) => FONTS[k] || FONTS.sans;
const tight = (k) => ['display', 'retro', 'serif', 'block', 'syne', 'rammetto', 'dmserif', 'abril'].includes(k);

const SHAPES = {
  rect:    { name: 'Prostokąt',   svg: "<rect width='100' height='100'/>" },
  rounded: { name: 'Zaokrąglony', svg: "<rect width='100' height='100' rx='16'/>" },
  circle:  { name: 'Koło',        svg: "<ellipse cx='50' cy='50' rx='50' ry='50'/>" },
  arch:    { name: 'Łuk',         svg: "<path d='M0 100V50A50 50 0 0 1 100 50V100Z'/>" },
  heart:   { name: 'Serce',       svg: "<path d='M50 92L10 52A23 23 0 0 1 50 17A23 23 0 0 1 90 52Z'/>" },
  star:    { name: 'Gwiazda',     svg: "<polygon points='50,3 61,37 97,37 68,58 79,94 50,72 21,94 32,58 3,37 39,37'/>" },
  blob:    { name: 'Plama',       svg: "<path d='M52 3C80 5 99 25 96 54C93 82 70 99 44 96C18 93 1 74 4 47C7 20 26 1 52 3Z'/>" },
  line:    { name: 'Linia',       svg: "<rect width='100' height='100'/>" },
};
const shapeSvg = (type, color, opacity = 1) =>
  `<svg viewBox='0 0 100 100' preserveAspectRatio='none' xmlns='http://www.w3.org/2000/svg' style='width:100%;height:100%;display:block'><g fill='${color}' fill-opacity='${opacity}'>${(SHAPES[type] || SHAPES.rect).svg}</g></svg>`;
const FRAME_SHAPES = { rect: 'Prostokąt', rounded: 'Zaokrąglona', circle: 'Owal', arch: 'Łuk' };
const frameRadius = (shape, w, h) => {
  if (shape === 'circle') return '50%';
  if (shape === 'rounded') return '5mm';
  if (shape === 'arch') { const r = Math.min(h, w / 2); return `${w / 2}mm ${w / 2}mm 0 0 / ${r}mm ${r}mm 0 0`; }
  return '0';
};

// ── Układy stron (szablony) ──────────────────────────────────────────────────
// F = ramka na zdjęcie, T = pole tekstowe. Wymiary w mm.
const M = 14, G = 5, FW = PAGE_W - 2 * M, BH = 236, HW = (FW - G) / 2, HH = (BH - G) / 2;
const F = (x, y, w, h, shape = 'rect') => ({ type: 'photo', x, y, w, h, shape });
const T = (x, y, w, h, size = 4.6, extra = {}) => ({ type: 'text', x, y, w, h, size, ...extra });
const CAP = () => T(M, M + BH + 5, FW, 16, 4.6);
const LAYOUTS = [
  { id: 'blank',    name: 'Pusta',            els: () => [] },
  { id: 'one',      name: 'Jedno',            els: () => [F(M, M, FW, BH), CAP()] },
  { id: 'full',     name: 'Na całą stronę',   els: () => [F(0, 0, PAGE_W, PAGE_H)] },
  { id: 'fullText', name: 'Całe + napis',     els: () => [F(0, 0, PAGE_W, PAGE_H), T(18, 236, 180, 30, 8, { font: 'display', color: '#FFFFFF' })] },
  { id: 'twoV',     name: 'Dwa obok',         els: () => [F(M, M, HW, BH), F(M + HW + G, M, HW, BH), CAP()] },
  { id: 'twoH',     name: 'Dwa pod sobą',     els: () => [F(M, M, FW, HH), F(M, M + HH + G, FW, HH), CAP()] },
  { id: 'threeTop', name: 'Duże u góry + 2',  els: () => [F(M, M, FW, HH), F(M, M + HH + G, HW, HH), F(M + HW + G, M + HH + G, HW, HH), CAP()] },
  { id: 'threeL',   name: 'Duże z lewej + 2', els: () => [F(M, M, 120, BH), F(M + 120 + G, M, FW - 120 - G, HH), F(M + 120 + G, M + HH + G, FW - 120 - G, HH), CAP()] },
  { id: 'four',     name: 'Cztery',           els: () => [F(M, M, HW, HH), F(M + HW + G, M, HW, HH), F(M, M + HH + G, HW, HH), F(M + HW + G, M + HH + G, HW, HH), CAP()] },
  { id: 'six',      name: 'Sześć',            els: () => { const h = (BH - 2 * G) / 3; const a = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) a.push(F(M + c * (HW + G), M + r * (h + G), HW, h)); return [...a, CAP()]; } },
  { id: 'mosaic',   name: 'Mozaika',          els: () => { const h3 = (BH - 2 * G) / 3, w3 = (FW - 2 * G) / 3; return [F(M, M, FW, 2 * h3 + G), F(M, M + 2 * (h3 + G), w3, h3), F(M + w3 + G, M + 2 * (h3 + G), w3, h3), F(M + 2 * (w3 + G), M + 2 * (h3 + G), w3, h3), CAP()]; } },
  { id: 'polaroid', name: 'Polaroid',         els: () => [F(33, 34, 150, 160), T(33, 202, 150, 40, 6, { font: 'display' })] },
  { id: 'circle',   name: 'Okrągłe',          els: () => [F(28, 40, 160, 160, 'circle'), T(28, 214, 160, 34, 5)] },
  { id: 'arch',     name: 'Łuk',              els: () => [F(33, 30, 150, 190, 'arch'), T(33, 228, 150, 34, 5)] },
  { id: 'textTop',  name: 'Tytuł + zdjęcie',  els: () => [T(M, M, FW, 34, 11, { font: 'display', align: 'left' }), F(M, M + 40, FW, BH - 26)] },
  { id: 'textHalf', name: 'Zdjęcie + tekst',  els: () => [F(M, M, FW, 150), T(M, 172, FW, 96, 4.6, { align: 'left' })] },
  { id: 'text',     name: 'Sam tekst',        els: () => [T(24, 40, 168, 206, 6)] },
];

// ── Pomocnicze ───────────────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MM_PX = 96 / 25.4;
const mm = (v) => `${Math.round(v * 1000) / 1000}mm`;
const r1 = (v) => Math.round(v * 10) / 10;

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
const toDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

// ── Zdjęcia klienta (IndexedDB, w razie braku – pamięć) ──────────────────────
const db = (() => {
  let p;
  const mem = new Map();
  let useMem = !window.indexedDB;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('patternto-editor', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = async (mode, op, a, b) => {
    if (!useMem) {
      try {
        const d = await open();
        return await new Promise((res, rej) => {
          const t = d.transaction('photos', mode);
          const s = t.objectStore('photos');
          const req = op === 'put' ? s.put(a, b) : op === 'get' ? s.get(a) : op === 'del' ? s.delete(a) : s.clear();
          t.oncomplete = () => res(req.result);
          t.onerror = () => rej(t.error);
        });
      } catch { useMem = true; }
    }
    if (op === 'put') mem.set(b, a); else if (op === 'get') return mem.get(a); else if (op === 'del') mem.delete(a); else mem.clear();
    return undefined;
  };
  return { put: (id, val) => run('readwrite', 'put', val, id), get: (id) => run('readonly', 'get', id), del: (id) => run('readwrite', 'del', id), clear: () => run('readwrite', 'clear') };
})();

const viewUrls = new Map();
async function loadViewUrl(id) {
  if (viewUrls.has(id)) return viewUrls.get(id);
  const rec = await db.get(id);
  if (!rec) return null;
  const url = URL.createObjectURL(rec.view);
  viewUrls.set(id, url);
  return url;
}

// Zdjęcia z iPhone'a (HEIC/HEIF): Safari czyta je samo, w innych przeglądarkach konwertujemy do JPG
const isHeicFile = (f) => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type);
let heicLib = null;
function loadHeic() {
  if (window.HeicTo) return Promise.resolve(window.HeicTo);
  if (window.PT_OFFLINE_PDF) return Promise.reject(new Error('HEIC w podglądzie offline nie działa'));
  heicLib = heicLib || new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = `${API_BASE}/store/vendor/heic-to.js`;
    s.onload = () => res(window.HeicTo);
    s.onerror = () => { heicLib = null; rej(new Error('Nie udało się wczytać konwertera HEIC')); };
    document.head.append(s);
  });
  return heicLib;
}
let heicQueue = Promise.resolve();
async function decodeImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (err) {
    if (!isHeicFile(file)) throw err;
    const heicTo = await loadHeic();
    const prev = heicQueue; let release; heicQueue = new Promise((r) => { release = r; });
    await prev;   // HEIC zamieniamy po jednym – to ciężkie i na telefonie potrafi zabić kartę
    let jpg; try { jpg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }); } finally { release(); }
    return createImageBitmap(jpg, { imageOrientation: 'from-image' });
  }
}
async function processFile(file) {
  const bmp = await decodeImage(file);
  // Najpierw duża wersja (do druku), potem podgląd liczony z niej – mniej pracy niż dwa razy z oryginału
  const draw = (src, sw, sh, max) => {
    const s = Math.min(1, max / Math.max(sw, sh));
    const w = Math.round(sw * s), h = Math.round(sh * s);
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h);
    return { c, w, h };
  };
  const enc = (c, q) => (c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: q }) : new Promise((r) => c.toBlob(r, 'image/jpeg', q)));
  // Zwykły JPG z aparatu/telefonu (do ~4100 px, do 6 MB) zapisujemy bez przeliczania – to najwolniejszy krok.
  // Do druku i tak idzie wersja max 3000 px (zmniejszana dopiero przy robieniu PDF).
  const keepOriginal = /^image\/jpe?g$/i.test(file.type) && file.size <= 6e6 && Math.max(bmp.width, bmp.height) <= 4100;
  const s3 = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
  const W = Math.round(bmp.width * s3), H = Math.round(bmp.height * s3);
  let fullBlob, V;
  if (keepOriginal) {
    V = draw(bmp, bmp.width, bmp.height, 1200);
    bmp.close?.();
    fullBlob = file;
  } else {
    const F = draw(bmp, bmp.width, bmp.height, 3000);
    bmp.close?.();
    V = draw(F.c, F.w, F.h, 1200);
    fullBlob = await enc(F.c, 0.9);
  }
  const viewBlob = await enc(V.c, 0.82);
  const id = uid();
  await db.put(id, { full: fullBlob, view: viewBlob });
  viewUrls.set(id, URL.createObjectURL(viewBlob));
  return { id, w: W, h: H, name: file.name, size: file.size };
}

// ── Pliki sklepu: naklejki, wzory, grafiki okładki ───────────────────────────
// Z serwera: listy z /api/media/<folder>, pliki z /assets/<folder>/.
// W wersji jednoplikowej: window.PT_MEDIA = { naklejki: {nazwa: dataURL}, wzory: {...}, okladki: {...} }
const media = { naklejki: [], wzory: [], okladki: [] };
const MEDIA_DIR = { naklejki: 'stickers', wzory: 'wzory', okladki: 'okladki' };
const mediaSrc = (kind, name) => (window.PT_MEDIA ? window.PT_MEDIA[kind]?.[name] || '' : `${API_BASE}/assets/${MEDIA_DIR[kind]}/${encodeURIComponent(name)}`);
// Lżejsze wersje do edytora (WEBP z serwera): 's' – miniatury w siatkach, 'm' – podgląd na okładce. Druk zawsze z oryginału.
const lightSrc = (kind, name, size) => (window.PT_MEDIA || !/\.(png|jpe?g|webp)$/i.test(name) ? mediaSrc(kind, name) : `${API_BASE}/assets/min/${MEDIA_DIR[kind]}/${size}/${encodeURIComponent(name)}`);
// Wzory szersze niż FULL_PATTERN_PX (np. eksport z Canvy na całą okładkę) nie są powtarzane,
// tylko rozciągane raz na całą okładkę – inaczej na łączeniach kafelków widać „szwy”.
const FULL_PATTERN_PX = 2000;
let patternSizes = {};
const patternMM = (name) => patternSizes[name]?.[2] || 0; // domyślna szerokość kafelka (mm), z pliku SVG
const isFullPattern = (name) => !patternMM(name) && (patternSizes[name]?.[0] || 0) >= FULL_PATTERN_PX;
// Rozmiar dużego wzoru w mm: 100% = pokrywa całą okładkę, więcej = powiększony (wycinek ze środka, bez szwów)
function fullPatternSize(name, w, h, zoom = 100) {
  const [iw, ih] = patternSizes[name] || [1, 1];
  const s = Math.max(w / iw, h / ih) * Math.max(100, zoom) / 100;
  return `${(iw * s).toFixed(2)}mm ${(ih * s).toFixed(2)}mm`;
}
// Wzory z okładek Canvy (c-…) mają oś symetrii (grzbiet Canvy) w 48,85% szerokości, a nie na środku.
// Ustawiamy je tak, żeby ta oś trafiła dokładnie na środek naszego grzbietu – inaczej wzór „ucieka” w bok.
const CANVA_AXIS = 0.4885;
function fullPatternBox(name, w, h, zoom, axisX) {
  const [iw, ih] = patternSizes[name] || [1, 1];
  const a = name.startsWith('c-') ? CANVA_AXIS : 0.5;
  const s = Math.max(w / iw, h / ih, axisX / (a * iw), (w - axisX) / ((1 - a) * iw)) * Math.max(100, zoom || 100) / 100;
  const dw = iw * s, dh = ih * s;
  return { size: `${dw.toFixed(2)}mm ${dh.toFixed(2)}mm`, pos: `${(axisX - a * dw).toFixed(2)}mm ${((h - dh) / 2).toFixed(2)}mm` };
}
async function loadMedia() {
  for (const kind of Object.keys(media)) {
    try {
      media[kind] = window.PT_MEDIA ? Object.keys(window.PT_MEDIA[kind] || {}) : await (await fetch(`${API_BASE}/api/media/${kind}`)).json();
    } catch { media[kind] = []; }
  }
  if (!window.PT_MEDIA) { try { patternSizes = await (await fetch(`${API_BASE}/api/media-rozmiary/wzory`)).json(); } catch { patternSizes = {}; } }
  if (!window.PT_MEDIA) { try { patternCats = await (await fetch(`${API_BASE}/assets/wzory/kategorie.json`, { cache: 'no-cache' })).json(); } catch { patternCats = {}; } }
  if (!window.PT_MEDIA) { try { gfxInfo = await (await fetch(`${API_BASE}/assets/okladki/kategorie.json`, { cache: 'no-cache' })).json(); } catch { gfxInfo = {}; } }
  if (!window.PT_MEDIA) { try { stickerInfo = await (await fetch(`${API_BASE}/assets/stickers/kategorie.json`, { cache: 'no-cache' })).json(); } catch { stickerInfo = {}; } }
}
// Grafiki: kategoria i kolory (assets/okladki/kategorie.json: plik → { cat, colors })
let gfxInfo = {};
let stickerInfo = {};
// filtr osobno dla grafik okładki i naklejek; cat null = pierwsza kategoria
const mediaFilter = { okladki: { cat: null, color: null }, naklejki: { cat: null, color: null } };
const GFX_CATS = [['swieta', 'Święta'], ['wakacje', 'Wakacje'], ['rosliny', 'Rośliny'], ['jedzenie', 'Jedzenie i drinki'], ['zwierzeta', 'Zwierzęta'], ['miejsca', 'Miejsca'], ['ozdoby', 'Ozdoby']];
const GFX_COLORS = [['rozowy', 'Różowy', '#F2A7BE'], ['czerwony', 'Czerwony', '#C8323C'], ['pomaranczowy', 'Pomarańczowy', '#F08A3C'], ['zolty', 'Żółty', '#F3CF45'], ['zielony', 'Zielony', '#6DA55A'], ['niebieski', 'Niebieski', '#4F86C6'], ['fioletowy', 'Fioletowy', '#9C6BC4'], ['brazowy', 'Brązowy', '#8A5A3C'], ['bialy', 'Biały i beżowy', '#F6EFE6'], ['szary', 'Szary i czarny', '#6B6B6B']];
const infoOf = (lib) => (lib === 'naklejki' ? stickerInfo : gfxInfo);
const gfxHidden = (n, lib = 'okladki') => infoOf(lib)[n]?.cat === 'ukryty' || /^przyklad-/.test(n);
// Kategorie wzorów (assets/wzory/kategorie.json: plik → kategoria); nowe pliki bez wpisu trafiają do „Inne”
let patternCats = {};
let patternFilter = null;   // null = pierwsza kategoria z wzorami (żeby było widać, że są kategorie)
const PATTERN_CATS = [['paski', 'Paski'], ['kropki', 'Kropki'], ['fale', 'Fale i linie'], ['poziomice', 'Poziomice'], ['zygzaki', 'Zygzaki'], ['kratka', 'Kratka'],
  ['geometryczne', 'Geometryczne'], ['kwiaty', 'Kwiaty i liście'], ['ornamenty', 'Ornamenty'], ['serduszka', 'Serduszka i kokardki'], ['gwiazdki', 'Gwiazdki'],
  ['zwierzece', 'Zwierzęce'], ['retro', 'Retro'], ['tekstury', 'Tekstury'], ['motywy', 'Motywy'], ['inne', 'Inne']];
const patternCat = (name) => patternCats[name] || 'inne';
// „ukryty” = wzór tylko do konkretnej gotowej okładki (np. Rosja) – nie ma go na liście wzorów do wyboru
const patternHidden = (name) => patternCats[name] === 'ukryty';

// ── Stan ─────────────────────────────────────────────────────────────────────
let state = null;
let current = 'cover';
let selected = null;        // id zaznaczonego elementu
let editingText = null;     // id tekstu w trakcie edycji
let cropMode = null;        // id zdjęcia w trybie kadrowania
let undoStack = [];
let redoStack = [];
let saveTimer = null;
const overflowIds = new Set();

const pageAt = (key) => (key === 'cover' ? state.cover : state.pages[key]);
const pageLabel = (key) => (key === 'cover' ? 'Okładka' : `Strona ${key + 1}`);
const photoMeta = (id) => state.photos.find((p) => p.id === id);
const findEl = (id, page = pageAt(current)) => page.elements.find((e) => e.id === id);
const pageSize = (key) => (key === 'cover' ? [coverW(state.pages.length), COVER_H] : [PAGE_W, PAGE_H]);
const yearText = () => state.cover.elements.find((e) => e.role === 'year')?.text || '';

function makeEl(spec) {
  const e = { id: uid(), rot: 0, ...spec };
  if (e.type === 'photo') Object.assign(e, { photo: null, graphic: null, zoom: 1, ox: 0, oy: 0, border: 0, borderColor: '#FFFFFF', shape: e.shape || 'rect' });
  if (e.type === 'text') Object.assign(e, { text: e.text || '', font: e.font || 'sans', color: e.color || '#45332E', align: e.align || 'center', bold: !!e.bold, size: e.size || 4.6 });
  if (e.type === 'shape') Object.assign(e, { shape: e.shape || 'rect', color: e.color || '#F6D1DA', opacity: e.opacity ?? 100 });
  return e;
}

function newPage(layoutId = 'blank') {
  const L = LAYOUTS.find((l) => l.id === layoutId) || LAYOUTS[0];
  return { id: uid(), layout: L.id, bg: '#FFFFFF', elements: L.els().map(makeEl) };
}
// Nowe strony od razu z ramkami na zdjęcia (bez pustych podpisów), na zmianę kilka układów
const START_LAYOUTS = ['one', 'twoH', 'threeTop', 'four', 'twoV', 'mosaic'];
function startPage(i) {
  const p = newPage(START_LAYOUTS[i % START_LAYOUTS.length]);
  p.elements = p.elements.filter((e) => e.type !== 'text');
  return p;
}

// Wzór okładki: bez koloru – oryginalny plik, z kolorem – plik jako maska wypełniona kolorem
// full = true: jeden obraz na całą okładkę (bez powtarzania, wyśrodkowany)
function patternStyle(src, color, size, opacity = 1, full = false, fullPos = null) {
  const rep = full ? 'no-repeat' : 'repeat';
  const sz = full ? (size && size.includes('mm ') ? size : 'cover') : size;
  const pos = full ? fullPos || 'center' : '0 0';
  if (!color) return { backgroundImage: `url("${src}")`, backgroundSize: sz, backgroundRepeat: rep, backgroundPosition: pos, opacity: String(opacity) };
  const m = `url("${src}")`;
  return { backgroundColor: color, webkitMaskImage: m, maskImage: m, webkitMaskSize: sz, maskSize: sz, webkitMaskRepeat: rep, maskRepeat: rep, webkitMaskPosition: pos, maskPosition: pos, opacity: String(opacity) };
}
function spineOf() {
  const sp = state.cover.spine || (state.cover.spine = {});
  if (sp.font === undefined) sp.font = 'display';
  if (sp.pos === undefined) sp.pos = 'center';
  if (sp.color === undefined) sp.color = null;
  return sp;
}
const titleColor = () => state.cover.elements.find((e) => e.type === 'title')?.color || '#45332E';
const LOGO_SRC = `${API_BASE}/store/img/logo-znak.svg`;
// Kolor znaku wodnego: jak nazwa kraju z przodu, ale nigdy zlany z tłem okładki
function hexRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function luminance(rgb) { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// Znak wodny zawsze w kolorze nazwy kraju (bez podmiany na biały/brązowy przy słabym kontraście)
function logoColor() {
  return titleColor();
}

// Okładka: nazwa kierunku, pod nią rok (mniejszy, po prawej), pole na środku przodu
function coverGeom(pages) {
  const W = coverW(pages), sp = spineMm(pages);
  const back = (W - sp) / 2;
  return { W, sp, back, frontX: back + sp, visW: back - COVER_WRAP };
}
// Okładka „od zera”: jasnoróżowe tło jak na stronie, białe kropeczki, rok nad nazwą kraju (jak w gotowych okładkach),
// na środku puste pole: klient klika i wybiera zdjęcie albo grafikę.
const STARTER = { bg: '#FBE4EA', pattern: 'w20-kropeczki.svg', patternColor: '#FFFFFF', ink: '#C47A8E' };
function newCover(dest, pages, lang = 'en') {
  const g = coverGeom(pages);
  const name = coverName(dest, lang);
  const tSize = name.length <= 7 ? 44 : name.length <= 10 ? 34 : name.length <= 14 ? 26 : 20;
  const maxW = g.visW - 24;
  const estW = name.length * tSize * 0.5 + 6;
  const tW = Math.min(maxW, estW);
  const tH = tSize * 1.25 * Math.ceil(estW / maxW);
  const ys = r1(tSize * 0.45), yearY = COVER_WRAP + 18;
  const y = r1(yearY + 0.9 * ys - 0.01 * tSize);
  const S = 150;
  const tx = r1(g.frontX + (g.visW - tW) / 2);
  return {
    bg: STARTER.bg,
    pattern: STARTER.pattern, patternSize: patternMM(STARTER.pattern) || 60, patternOpacity: 100, patternColor: STARTER.patternColor,
    spine: { color: null, font: 'display', pos: 'center' },
    elements: [
      makeEl({ type: 'title', x: tx, y, w: r1(tW), h: r1(tH), size: tSize, color: STARTER.ink, align: 'center', font: 'display' }),
      makeEl({ type: 'text', role: 'year', x: tx, y: yearY, w: r1(tW), h: r1(ys * 1.15), size: ys, text: String(new Date().getFullYear()), font: 'dmserif', align: 'center', color: STARTER.ink }),
      makeEl({ type: 'photo', x: r1(g.frontX + g.visW / 2 - S / 2), y: r1(COVER_WRAP + (COVER_H - 2 * COVER_WRAP) * 0.6 - S / 2), w: S, h: S, shape: 'rect' }),
    ],
  };
}
async function startBlankCover() {
  const before = JSON.stringify(state);
  state.cover = newCover(state.dest, state.pages.length, state.lang);
  fitCoverTitle();
  pushUndo(before);
  afterChange(true);
}

function newAlbum(dest, pages, lang = 'en') {
  const code = COUNTRIES[dest] ? dest : 'GR';
  const n = clamp(pages - (pages % 2), MIN_PAGES, MAX_PAGES);
  return { v: 2, id: uid(), dest: code, lang: lang === 'pl' ? 'pl' : 'en', cover: newCover(code, n, lang), photos: [], pages: Array.from({ length: n }, (_, i) => startPage(i)), updatedAt: Date.now() };
}

// ── Kilka projektów na urządzeniu ────────────────────────────────────────────
// Każdy projekt osobno w localStorage (pt-album-v2:<id>), lista z krótkim opisem w pt-projekty.
const LIST_KEY = 'pt-projekty', ACTIVE_KEY = 'pt-projekt-aktywny';
const projKey = (id) => `${STORAGE_KEY}:${id}`;
const readList = () => { try { const l = JSON.parse(localStorage.getItem(LIST_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
const writeList = (l) => { try { localStorage.setItem(LIST_KEY, JSON.stringify(l)); } catch { /* trudno */ } };
const projMeta = (s) => ({ id: s.id, dest: s.dest, lang: s.lang, place: s.place?.pl || '', pages: s.pages.length, readyId: s.cover.readyId || null, bg: s.cover.bg || '#F4E8E1', photos: s.photos.length, updatedAt: s.updatedAt || Date.now() });
const projName = (m) => m.place || COUNTRIES[m.dest] || 'Album';
// Stary zapis (jeden projekt pod pt-album-v2) → nowa lista
function migrateProjects() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s?.v === 2 && s.id && !localStorage.getItem(projKey(s.id))) {
      localStorage.setItem(projKey(s.id), raw);
      writeList([projMeta(s), ...readList().filter((m) => m.id !== s.id)]);
      localStorage.setItem(ACTIVE_KEY, s.id);
    }
    localStorage.removeItem(STORAGE_KEY);
  } catch { /* zostaw jak jest */ }
}
async function readProject(id) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(projKey(id)) || 'null'); } catch { s = null; }
  if (!s || s.v !== 2) return null;
  if (s.photos?.length) {
    await Promise.all(s.photos.map((p) => loadViewUrl(p.id).catch(() => null)));
    s.photos = s.photos.filter((p) => viewUrls.has(p.id));
  }
  return s;
}
async function openProject(id) {
  if (state && saveTimer) writeNow();
  const s = await readProject(id);
  if (!s) return false;
  state = s; undoStack = []; redoStack = [];
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* trudno */ }
  boot();
  return true;
}
async function deleteProject(id) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(projKey(id)) || 'null'); } catch { s = null; }
  const mine = new Set((s?.photos || []).map((p) => p.id));
  // zdjęcie usuwamy tylko, gdy nie używa go inny projekt
  for (const m of readList()) {
    if (m.id === id || !mine.size) continue;
    try { (JSON.parse(localStorage.getItem(projKey(m.id)) || '{}').photos || []).forEach((p) => mine.delete(p.id)); } catch { /* pomiń */ }
  }
  await Promise.all([...mine].map((pid) => db.del(pid).catch(() => {})));
  mine.forEach((pid) => { const u = viewUrls.get(pid); if (u) URL.revokeObjectURL(u); viewUrls.delete(pid); });
  try { localStorage.removeItem(projKey(id)); } catch { /* trudno */ }
  writeList(readList().filter((m) => m.id !== id));
}
const fmtDate = (t) => new Date(t).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const plZdj = (n) => `${n} ${n === 1 ? 'zdjęcie' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'zdjęcia' : 'zdjęć'}`;
function projectsModal({ firstVisit = false } = {}) {
  if (state && saveTimer) writeNow();
  modal((box, close) => {
    box.classList.add('projects');
    box.setAttribute('aria-label', 'Moje projekty');
    const list = el('ul', { class: 'proj-list' });
    const draw = () => {
      const items = readList();
      list.innerHTML = '';
      if (!items.length) list.append(el('li', { class: 'proj-empty', text: 'Nie masz jeszcze zapisanych projektów.' }));
      for (const m of items) {
        const isCur = state && m.id === state.id;
        const img = m.readyId ? el('img', { src: `/assets/gotowe-okladki/${encodeURIComponent(m.readyId)}${m.lang === 'pl' ? '-pl' : ''}.jpg`, alt: '', loading: 'lazy' }) : null;
        const thumb = el('span', { class: 'proj-thumb', style: { background: m.bg } }, img || el('span', { text: projName(m).slice(0, 1) }));
        img?.addEventListener('error', () => img.remove());
        const info = el('span', { class: 'proj-info' }, el('strong', { text: projName(m) }), el('span', { class: 'small', text: `${m.pages} stron · ${plZdj(m.photos || 0)} · ${fmtDate(m.updatedAt)}` }));
        const actions = el('span', { class: 'proj-actions' });
        const normal = () => {
          actions.innerHTML = '';
          actions.append(
            isCur ? el('span', { class: 'proj-cur', text: 'Otwarty' })
              : el('button', { type: 'button', class: 'btn btn-primary', text: 'Otwórz', onClick: async () => { close(); await openProject(m.id); } }),
            Object.assign(el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': `Usuń projekt ${projName(m)}`, title: 'Usuń', onClick: ask }), { innerHTML: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>' }));
        };
        const ask = () => {
          actions.innerHTML = '';
          actions.append(el('span', { class: 'small', text: 'Usunąć?' }),
            el('button', { type: 'button', class: 'btn', text: 'Nie', onClick: normal }),
            el('button', { type: 'button', class: 'btn btn-danger', text: 'Tak', onClick: async () => {
              await deleteProject(m.id);
              if (isCur) {
                const rest = readList();
                if (rest.length) await openProject(rest[0].id);
                else { close(); location.href = '/albumy'; return; }
              }
              draw();
            } }));
        };
        normal();
        list.append(el('li', { class: isCur ? 'cur' : '' }, thumb, info, actions));
      }
    };
    draw();
    box.append(el('h2', { text: firstVisit ? 'Który projekt otwieramy?' : 'Moje projekty' }),
      el('p', { class: 'small', text: 'Projekty zapisują się na tym urządzeniu.' }),
      list,
      el('div', { class: 'actions' },
        el('a', { class: 'btn', href: '/albumy', text: '+ Nowy projekt' }),
        el('button', { type: 'button', class: 'btn btn-primary', text: firstVisit ? 'Kontynuuj ostatni' : 'Zamknij', onClick: close })));
  });
}

function writeNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!state) return;
  try {
    state.updatedAt = Date.now();
    localStorage.setItem(projKey(state.id), JSON.stringify(state));
    writeList([projMeta(state), ...readList().filter((m) => m.id !== state.id)]);
    try { localStorage.setItem(ACTIVE_KEY, state.id); } catch { /* trudno */ }
    setStatus('Zapisano');
  } catch { setStatus('Nie udało się zapisać – brak miejsca na urządzeniu'); }
}
function save() {
  clearTimeout(saveTimer);
  setStatus('Zapisywanie…');
  saveTimer = setTimeout(writeNow, 300);
}
// Zapis przy zamykaniu / odświeżaniu karty, żeby nie zgubić ostatniej zmiany
window.addEventListener('pagehide', () => { if (saveTimer) writeNow(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) writeNow(); });
function setStatus(t) { $('#saveStatus').textContent = t; }

function mutate(fn, { full = false } = {}) {
  const before = JSON.stringify(state);
  fn();
  if (JSON.stringify(state) === before) return;
  pushUndo(before);
  afterChange(full);
}
function pushUndo(before) {
  undoStack.push(before);
  if (undoStack.length > 80) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
function afterChange(full) {
  save();
  renderStage();
  renderPanel();
  if (full) renderStrip(); else updateStripItem(current);
  renderTray();
}
function restore(json) {
  state = JSON.parse(json);
  selected = null; editingText = null; cropMode = null;
  if (current !== 'cover' && current >= state.pages.length) current = state.pages.length - 1;
  afterChange(true);
  updateUndoButtons();
}
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(state)); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(state)); restore(redoStack.pop()); }
function updateUndoButtons() { $('#undoBtn').disabled = !undoStack.length; $('#redoBtn').disabled = !redoStack.length; }

// ── Kadr zdjęcia w ramce ─────────────────────────────────────────────────────
function placement(e) {
  const meta = photoMeta(e.photo);
  if (!meta) return null;
  const s = Math.max(e.w / meta.w, e.h / meta.h) * (e.zoom || 1);
  const dw = meta.w * s, dh = meta.h * s;
  return { s, dw, dh, left: (e.w - dw) / 2 + (e.ox || 0) * (dw - e.w) / 2, top: (e.h - dh) / 2 + (e.oy || 0) * (dh - e.h) / 2, dpi: 25.4 / s, meta };
}

// ── Rysowanie ────────────────────────────────────────────────────────────────
// opts.mode: 'edit' | 'thumb' | 'view' | 'print'
function buildPage(key, opts) {
  const page = pageAt(key);
  const [w, h] = pageSize(key);
  const isCover = key === 'cover';
  const root = el('div', { class: 'pg' + (isCover ? ' cover' : ''), style: { width: mm(w), height: mm(h), backgroundColor: page.bg } });
  if (isCover && page.pattern) {
    const src = opts.mode === 'print' ? opts.printMedia.get('wzory/' + page.pattern) : lightSrc('wzory', page.pattern, opts.mode === 'thumb' ? 's' : 'm');
    const full = isFullPattern(page.pattern);
    const g = coverGeom(state.pages.length);
    const fb = full ? fullPatternBox(page.pattern, w, h, page.patternZoom, g.back + g.sp / 2) : null;
    if (src) root.append(el('div', { class: 'pattern', style: patternStyle(src, page.patternColor, full ? fb.size : `${page.patternSize}mm auto`, (page.patternOpacity ?? 100) / 100, full, fb?.pos) }));
  }
  // Gotowa okładka: obrazek na całym przodzie (ze spadem)
  if (isCover && page.template) {
    const g = coverGeom(state.pages.length);
    const src = opts.mode === 'print' ? opts.printMedia.get('template') : page.template.url;
    if (src) root.append(el('div', { class: 'cover-template', style: { position: 'absolute', left: mm(g.frontX), top: 0, width: mm(w - g.frontX), height: mm(h), backgroundImage: `url("${src}")`, backgroundSize: 'cover', backgroundPosition: 'center' } }));
  }
  page.elements.forEach((e) => { if (e.hidden) return; const n = buildEl(e, opts); if (n) root.append(n); });
  if (isCover) decorateCover(root, opts);
  return root;
}

function buildEl(e, opts) {
  const edit = opts.mode === 'edit';
  const print = opts.mode === 'print';
  const box = el('div', {
    class: `el el-${e.type}` + (edit && e.type === 'photo' && e.photo ? ' can-pan' : ''),
    'data-id': e.id,
    style: { left: mm(e.x), top: mm(e.y), width: mm(e.w), height: mm(e.h), transform: e.rot ? `rotate(${e.rot}deg)` : '' },
  });

  if (e.type === 'photo') {
    const meta = e.photo && photoMeta(e.photo);
    box.style.borderRadius = frameRadius(e.shape, e.w, e.h);
    if (meta) {
      if (print) {
        box.append(el('img', { src: opts.printImgs.get(e.id), alt: '', style: { left: 0, top: 0, width: '100%', height: '100%' } }));
      } else {
        const pl = placement(e);
        const url = viewUrls.get(e.photo);
        if (url) box.append(el('img', { src: url, alt: '', draggable: 'false', style: { left: mm(pl.left), top: mm(pl.top), width: mm(pl.dw), height: mm(pl.dh) } }));
        if (edit && pl.dpi < LOWRES_DPI) box.append(el('span', { class: 'lowres', text: 'Słaba jakość' }));
      }
    } else if (e.graphic) {
      box.classList.add('graphic');
      const src = print ? opts.printMedia.get('okladki/' + e.graphic) : lightSrc('okladki', e.graphic, 'm');
      box.append(el('img', { src, alt: '', draggable: 'false', style: { left: 0, top: 0, width: '100%', height: '100%', objectFit: 'contain' } }));
    } else {
      if (print || opts.mode === 'view') return null;
      box.classList.add('empty');
      box.append(el('span', { class: 'add' }, photoIcon(), edit ? (e.useGraphic ? 'Wybierz grafikę' : current === 'cover' ? 'Zdjęcie albo grafika' : 'Dodaj zdjęcie') : ''));
    }
    if (e.border > 0 && (meta || e.graphic)) box.append(el('span', { class: 'frame', style: { border: `${e.border}mm solid ${e.borderColor}`, borderRadius: 'inherit' } }));
  }

  if (e.type === 'text' || e.type === 'title') {
    const txt = e.type === 'title' ? titleText() : e.role === 'country' ? coverName() : e.text;
    if (!txt && (print || opts.mode === 'view')) return null;
    Object.assign(box.style, {
      fontSize: mm(e.size), color: e.color, textAlign: e.align,
      fontFamily: fontOf(e.font).css,
      fontWeight: e.bold && e.font === 'sans' ? '700' : String(fontOf(e.font).weight),
      textTransform: (e.type === 'title' || e.role === 'country') && e.upper !== false ? 'uppercase' : '',
      lineHeight: e.type === 'title' || tight(e.font) ? '1.1' : '1.3',
    });
    const inner = el('div', { class: 'txt', text: txt || '' });
    if (!txt) { box.classList.add('empty'); if (edit) inner.setAttribute('data-placeholder', 'Wpisz tekst'); }
    if (edit && overflowIds.has(e.id)) box.classList.add('overflow');
    box.append(inner);
  }

  if (e.type === 'shape') box.innerHTML = shapeSvg(e.shape, e.color, (e.opacity ?? 100) / 100);
  if (e.type === 'sticker') {
    const lib = e.lib === 'okladki' ? 'okladki' : 'naklejki';
    const src = print ? opts.printMedia.get(lib + '/' + e.src) : lightSrc(lib, e.src, 'm');
    box.append(el('img', { src, alt: '', draggable: 'false' }));
  }
  return box;
}

function decorateCover(root, opts) {
  const g = coverGeom(state.pages.length);
  const color = titleColor();
  const sp = spineOf();
  const f = fontOf(sp.font);
  const len = COVER_H - 2 * COVER_WRAP - 40;
  root.append(el('div', {
    class: 'spine-text' + (opts.mode === 'edit' ? ' clickable' : ''), 'data-spine': '1', title: opts.mode === 'edit' ? 'Napis na grzbiecie – kliknij, żeby zmienić' : null,
    style: { left: mm(g.back + g.sp / 2 - len / 2), top: mm(COVER_H / 2 - g.sp / 2), width: mm(len), height: mm(g.sp), transform: 'rotate(90deg)', fontSize: mm(Math.max(2.8, g.sp * (sp.font === 'hand' ? 0.7 : 0.55))), letterSpacing: '.04em', color: sp.color || color, fontFamily: f.css, fontWeight: String(f.weight), textTransform: sp.font === 'hand' || sp.font === 'retro' ? 'none' : 'uppercase', justifyContent: { start: 'flex-start', center: 'center', end: 'flex-end' }[sp.pos] || 'center' },
    text: `${titleText()}  ${yearText()}`,
  }));
  // Znak wodny PatternTo: lewy górny róg tyłu (dół tyłu musi zostać pusty – wymóg Gelato).
  // Zawsze na wierzchu, w kolorze nazwy kraju (albo kontrastowym, gdy kolor zlewa się z tłem).
  const logoSrc = opts.mode === 'print' ? opts.printMedia.get('logo') : LOGO_SRC;
  const lw = 38, lh = lw * 176 / 212;
  if (logoSrc) root.append(el('div', {
    class: 'back-logo', role: 'img', 'aria-label': 'PatternTo',
    style: { left: mm(COVER_WRAP + 19), width: mm(lw), height: mm(lh), top: mm(COVER_WRAP + 22), backgroundColor: logoColor(), webkitMaskImage: `url("${logoSrc}")`, maskImage: `url("${logoSrc}")`, webkitMaskSize: 'contain', maskSize: 'contain', webkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', webkitMaskPosition: 'center', maskPosition: 'center' },
  }));
  if (opts.mode === 'edit') {
    const guide = (x, y, w, h) => root.append(el('div', { class: 'guide', style: { left: mm(x), top: mm(y), width: mm(w), height: mm(h) } }));
    guide(COVER_WRAP, COVER_WRAP, g.W - 2 * COVER_WRAP, COVER_H - 2 * COVER_WRAP);
    guide(g.back, 0, g.sp, COVER_H);
    const label = (x, y, t) => root.append(el('div', { class: 'guide-label', style: { left: mm(x), top: mm(y) }, text: t }));
    label(COVER_WRAP + 4, COVER_WRAP + 3, 'Tył');
    label(g.frontX + 4, COVER_WRAP + 3, 'Przód');
    label(g.back + g.sp + 1, COVER_H - COVER_WRAP - 8, `Grzbiet ${g.sp} mm`);
  }
}

function photoIcon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>';
  return s;
}

// ── Scena ────────────────────────────────────────────────────────────────────
let stageScale = 1; // px na mm
let stagePage = null;

function renderStage() {
  const box = $('#stageBox');
  box.innerHTML = '';
  const [w, h] = pageSize(current);
  const availW = Math.max(240, box.clientWidth - 10);
  const availH = window.innerWidth <= 820 ? 9999 : Math.max(320, box.clientHeight - 10);
  stageScale = Math.min(availW / w, availH / h, 3.2);
  const holder = el('div', { class: 'page-holder editing', style: { width: `${w * stageScale}px`, height: `${h * stageScale}px` } });
  const scaler = el('div', { class: 'scaler', style: { transform: `scale(${stageScale / MM_PX})` } });
  stagePage = buildPage(current, { mode: 'edit' });
  scaler.append(stagePage);
  holder.append(scaler);
  box.append(holder);
  drawGrid();
  drawSelection();
  if (drag) drawSnapLines();
  stagePage.addEventListener('pointerdown', onPointerDown);
  stagePage.addEventListener('dblclick', onDblClick);
  attachDrop(stagePage);
  checkOverflowVisible();
  if (editingText) activateTextEditor(editingText);

  $('#pageTitle').textContent = current === 'cover' ? 'Okładka' : `Strona ${current + 1} z ${state.pages.length}`;
  $('#prevBtn').disabled = current === 'cover';
  $('#nextBtn').disabled = current !== 'cover' && current >= state.pages.length - 1;
  $('#stageHint').textContent = cropMode
    ? 'Kadrowanie: przeciągnij zdjęcie, żeby wybrać kadr. Kliknij obok albo naciśnij Esc, żeby skończyć.'
    : 'Kliknij, żeby zaznaczyć · przeciągnij, żeby przesunąć · kropkami zmień rozmiar.';
}

function drawSelection() {
  if (!selected || !stagePage) return;
  const e = findEl(selected);
  if (!e) { selected = null; return; }
  const sel = el('div', { class: 'sel-box', style: { left: mm(e.x), top: mm(e.y), width: mm(e.w), height: mm(e.h), transform: e.rot ? `rotate(${e.rot}deg)` : '' } });
  // Uchwyty mają stałą wielkość na ekranie (na dotyku większe), niezależnie od powiększenia
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  sel.style.setProperty('--hs', `${Math.max(4.5, (coarse ? 16 : 10) / stageScale).toFixed(2)}mm`);
  stagePage.querySelector(`.el[data-id="${CSS.escape(e.id)}"]`)?.classList.add('touch-grab');
  if (editingText !== e.id) {
    if (e.type === 'photo' && e.photo) sel.append(el('span', { class: 'h h-move', 'data-handle': 'move', title: 'Przesuń ramkę', 'aria-hidden': 'true' }));
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((d) => sel.append(el('span', { class: `h h-${d}`, 'data-handle': d, 'aria-hidden': 'true' })));
  }
  stagePage.append(sel);
}

// Tekst „wystaje”, gdy jego wysokość przekracza pole (z małym zapasem na wysokie litery w Anton)
function isOverflowing(n) {
  const fs = parseFloat(getComputedStyle(n).fontSize) || 12;
  return n.querySelector('.txt').scrollHeight > n.clientHeight + Math.max(3, fs * 0.2);
}
function checkOverflowVisible() {
  stagePage.querySelectorAll('.el-text, .el-title').forEach((n) => {
    const over = isOverflowing(n);
    n.classList.toggle('overflow', over);
    if (over) overflowIds.add(n.dataset.id); else overflowIds.delete(n.dataset.id);
  });
}

// ── Prowadnice i przyciąganie ────────────────────────────────────────────────
const aids = { snap: true, grid: false };
try { Object.assign(aids, JSON.parse(localStorage.getItem('pt-aids') || '{}')); } catch { /* domyślne */ }
const GRID = 10; // mm
let snapLines = [];
// Linie, do których przyciągamy: krawędzie i środek strony, marginesy, krawędzie i środki innych elementów
function snapTargets(skipId) {
  const [W, H] = pageSize(current);
  const xs = [0, W, W / 2], ys = [0, H, H / 2];
  if (current === 'cover') {
    const g = coverGeom(state.pages.length);
    xs.push(COVER_WRAP, W - COVER_WRAP, g.back, g.frontX, g.frontX + g.visW / 2, COVER_WRAP + g.visW / 2);
    ys.push(COVER_WRAP, H - COVER_WRAP);
  } else { xs.push(M, W - M); ys.push(M, H - M); }
  pageAt(current).elements.forEach((o) => {
    if (o.id === skipId || o.rot) return;
    xs.push(o.x, o.x + o.w, o.x + o.w / 2);
    ys.push(o.y, o.y + o.h, o.y + o.h / 2);
  });
  return { xs, ys };
}
// Zwraca przesunięcie (mm), które przyciąga jedną z krawędzi do najbliższej linii
function snapAxis(values, targets, tol, grid) {
  let best = null;
  values.forEach((v) => targets.forEach((t) => { const d = t - v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t }; }));
  if (!best && grid) values.slice(0, 1).forEach((v) => { const t = Math.round(v / GRID) * GRID; if (Math.abs(t - v) <= tol) best = { d: t - v, at: t }; });
  return best;
}
function drawSnapLines() {
  if (!stagePage) return;
  const [W, H] = pageSize(current);
  snapLines.forEach(({ axis, at }) => stagePage.append(el('div', { class: `snap-line snap-${axis}`, style: axis === 'x' ? { left: mm(at), top: 0, height: mm(H) } : { top: mm(at), left: 0, width: mm(W) } })));
}
function drawGrid() {
  if (!aids.grid || !stagePage) return;
  stagePage.append(el('div', { class: 'grid-overlay', style: { backgroundSize: `${mm(GRID)} ${mm(GRID)}` } }));
}

// ── Mysz / dotyk ─────────────────────────────────────────────────────────────
let drag = null;

function onPointerDown(ev) {
  if (ev.button !== 0) return;
  if (ev.target.closest('[data-spine]')) {
    if (editingText) finishTextEdit();
    selected = null; photoTarget = null; showTab('page'); renderStage(); renderPanel();
    const g = document.getElementById('spineGroup');
    if (g) { g.scrollIntoView({ block: 'center', behavior: 'smooth' }); g.classList.add('flash'); setTimeout(() => g.classList.remove('flash'), 1200); }
    return;
  }
  const handle = ev.target.closest('[data-handle]');
  const node = ev.target.closest('.el');
  if (editingText && node?.dataset.id === editingText) return; // klik w edytowany tekst – zaznaczanie liter
  if (editingText) finishTextEdit();

  if (handle && selected && handle.dataset.handle === 'move') {
    const e = findEl(selected);
    drag = { type: 'move', id: e.id, x0: ev.clientX, y0: ev.clientY, s0: { x: e.x, y: e.y }, before: JSON.stringify(state), wasSelected: true, moved: false };
    return startDrag(ev);
  }
  if (handle && selected) {
    const e = findEl(selected);
    drag = { type: 'resize', dir: handle.dataset.handle, id: e.id, x0: ev.clientX, y0: ev.clientY, s0: { x: e.x, y: e.y, w: e.w, h: e.h }, before: JSON.stringify(state), keep: e.type === 'sticker' || ev.shiftKey };
    return startDrag(ev);
  }
  if (!node) {
    if (cropMode || selected) { cropMode = null; selected = null; photoTarget = null; renderStage(); renderPanel(); }
    return;
  }
  const e = findEl(node.dataset.id);
  if (cropMode && cropMode !== e.id) cropMode = null;

  // Klik w samo zdjęcie: przesuwanie zdjęcia w środku ramki (kadr). Ramkę przesuwa uchwyt nad nią.
  if (e.type === 'photo' && e.photo) {
    if (selected !== e.id) { selected = e.id; photoTarget = null; showTab('page'); renderStage(); renderPanel(); if (ev.pointerType === 'touch') return; }
    drag = { type: 'pan', moved: false, id: e.id, x0: ev.clientX, y0: ev.clientY, ox0: e.ox || 0, oy0: e.oy || 0, before: JSON.stringify(state) };
    return startDrag(ev);
  }
  const wasSelected = selected === e.id;
  if (!wasSelected) { selected = e.id; photoTarget = null; showTab('page'); renderStage(); renderPanel(); if (ev.pointerType === 'touch') return; }
  drag = { type: 'move', id: e.id, x0: ev.clientX, y0: ev.clientY, s0: { x: e.x, y: e.y }, before: JSON.stringify(state), wasSelected, moved: false };
  startDrag(ev);
}

function onDblClick(ev) {
  const node = ev.target.closest('.el');
  if (!node) return;
  const e = findEl(node.dataset.id);
  if (e.type === 'text' && editingText !== e.id) startTextEdit(e.id);
}

// Safari/iOS i Chrome na Androidzie potrafią przewijać stronę (zwłaszcza w pionie albo „pociągnij, by odświeżyć”)
// mimo touch-action – gdy trwa przeciąganie elementu, blokujemy przewijanie wprost na zdarzeniu dotyku.
document.addEventListener('touchmove', (ev) => { if (drag) ev.preventDefault(); }, { passive: false });
document.addEventListener('touchstart', (ev) => {
  const t = ev.target.closest?.('#stageBox .touch-grab, #stageBox .sel-box .h');
  if (t && !t.closest('[contenteditable="true"]') && !(editingText && t.dataset.id === editingText)) ev.preventDefault();
}, { passive: false });

function startDrag(ev) {
  ev.preventDefault();
  drag.pid = ev.pointerId;
  // Strona edytora jest przerysowywana przy każdym ruchu – przechwyt na stałym kontenerze,
  // żeby dotyk (zwłaszcza Safari) nie zgubił się po usunięciu elementu spod palca
  try { $('#stageBox').setPointerCapture(ev.pointerId); } catch {}
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(ev) {
  if (!drag || ev.pointerId !== drag.pid) return;
  if (ev.pointerType === 'touch') ev.preventDefault();
  const dx = (ev.clientX - drag.x0) / stageScale;
  const dy = (ev.clientY - drag.y0) / stageScale;
  const e = findEl(drag.id);
  if (!e) return;
  const [PW, PH] = pageSize(current);
  if (drag.type === 'move') {
    if (Math.abs(dx) + Math.abs(dy) > 0.8) drag.moved = true;
    if (!drag.moved) return;
    let nx = drag.s0.x + dx, ny = drag.s0.y + dy;
    snapLines = [];
    if (aids.snap && !ev.altKey && !e.rot) {
      const T = drag.targets || (drag.targets = snapTargets(e.id));
      const tol = 7 / stageScale;
      const sx = snapAxis([nx, nx + e.w / 2, nx + e.w], T.xs, tol, aids.grid);
      const sy = snapAxis([ny, ny + e.h / 2, ny + e.h], T.ys, tol, aids.grid);
      if (sx) { nx += sx.d; snapLines.push({ axis: 'x', at: sx.at }); }
      if (sy) { ny += sy.d; snapLines.push({ axis: 'y', at: sy.at }); }
    }
    e.x = r1(clamp(nx, -e.w + 5, PW - 5));
    e.y = r1(clamp(ny, -e.h + 5, PH - 5));
  } else if (drag.type === 'resize') {
    const s = drag.s0, d = drag.dir;
    let { x, y, w, h } = s;
    if (d.includes('e')) w = s.w + dx;
    if (d.includes('s')) h = s.h + dy;
    if (d.includes('w')) { w = s.w - dx; x = s.x + dx; }
    if (d.includes('n')) { h = s.h - dy; y = s.y + dy; }
    if (drag.keep && d.length === 2) {
      const f = Math.max(w / s.w, h / s.h);
      w = s.w * f; h = s.h * f;
      if (d.includes('w')) x = s.x + s.w - w;
      if (d.includes('n')) y = s.y + s.h - h;
    }
    snapLines = [];
    if (aids.snap && !ev.altKey && !e.rot && !drag.keep) {
      const T = drag.targets || (drag.targets = snapTargets(e.id));
      const tol = 7 / stageScale;
      if (d.includes('e')) { const s1 = snapAxis([x + w], T.xs, tol, aids.grid); if (s1) { w += s1.d; snapLines.push({ axis: 'x', at: s1.at }); } }
      if (d.includes('w')) { const s1 = snapAxis([x], T.xs, tol, aids.grid); if (s1) { x += s1.d; w -= s1.d; snapLines.push({ axis: 'x', at: s1.at }); } }
      if (d.includes('s')) { const s1 = snapAxis([y + h], T.ys, tol, aids.grid); if (s1) { h += s1.d; snapLines.push({ axis: 'y', at: s1.at }); } }
      if (d.includes('n')) { const s1 = snapAxis([y], T.ys, tol, aids.grid); if (s1) { y += s1.d; h -= s1.d; snapLines.push({ axis: 'y', at: s1.at }); } }
    }
    const min = e.type === 'shape' ? 1 : 6;
    if (w < min) { if (d.includes('w')) x -= min - w; w = min; }
    if (h < min) { if (d.includes('n')) y -= min - h; h = min; }
    Object.assign(e, { x: r1(x), y: r1(y), w: r1(w), h: r1(h) });
  } else if (drag.type === 'pan') {
    const pl = placement({ ...e, ox: 0, oy: 0 });
    const rx = (pl.dw - e.w) / 2, ry = (pl.dh - e.h) / 2;
    e.ox = rx > 0.01 ? clamp(drag.ox0 + dx / rx, -1, 1) : 0;
    e.oy = ry > 0.01 ? clamp(drag.oy0 + dy / ry, -1, 1) : 0;
  }
  patchStage(e);
}
// Podczas przeciągania przerysowujemy tylko przesuwany element, zaznaczenie i linie przyciągania –
// nie całą stronę (tło, wzór, zdjęcia), co na słabszych komputerach i telefonach mocno spowalniało edytor.
function patchStage(e) {
  const old = stagePage?.querySelector(`.el[data-id="${CSS.escape(e.id)}"]`);
  const n = old && buildEl(e, { mode: 'edit' });
  if (!n) { renderStage(); return; }
  old.replaceWith(n);
  stagePage.querySelectorAll(':scope > .sel-box, :scope > .snap-line').forEach((x) => x.remove());
  drawSelection();
  drawSnapLines();
  if (n.matches('.el-text, .el-title')) checkOverflowVisible();
}

function onPointerUp(ev) {
  if (drag && ev && ev.pointerId !== drag.pid) return;
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerUp);
  if (!drag) return;
  if (snapLines.length) { snapLines = []; stagePage?.querySelectorAll('.snap-line').forEach((n) => n.remove()); }
  const d = drag;
  drag = null;
  if (JSON.stringify(state) !== d.before) { pushUndo(d.before); save(); updateStripItem(current); renderPanel(); return; }
  if (d.type === 'move' && !d.moved) {
    const e = findEl(d.id);
    if (e.type === 'text' && d.wasSelected) startTextEdit(e.id);
    if (e.type === 'photo' && !e.photo && !e.graphic && !(current === 'cover' && e.useGraphic) && current !== 'cover') choosePhotoFor(e.id);
  }
}

// ── Edycja tekstu na stronie ─────────────────────────────────────────────────
let textBefore = null;
function startTextEdit(id) {
  const e = findEl(id);
  if (!e || e.type !== 'text' || e.role === 'country') return;
  textBefore = JSON.stringify(state);
  editingText = id;
  selected = id;
  renderStage();
  renderPanel();
}
function activateTextEditor(id) {
  const node = stagePage.querySelector(`.el[data-id="${id}"]`);
  const e = findEl(id);
  if (!node || !e) return;
  const inner = node.querySelector('.txt');
  node.classList.add('editing');
  node.classList.remove('empty');
  inner.removeAttribute('data-placeholder');
  inner.contentEditable = 'plaintext-only';
  inner.setAttribute('data-placeholder', 'Wpisz tekst');
  if (inner.contentEditable !== 'plaintext-only') inner.contentEditable = 'true';
  inner.setAttribute('role', 'textbox');
  inner.setAttribute('aria-multiline', 'true');
  inner.setAttribute('aria-label', 'Tekst na stronie');
  inner.addEventListener('input', () => {
    e.text = inner.innerText.replace(/\n$/, '');
    const over = isOverflowing(node);
    node.classList.toggle('overflow', over);
    if (over) overflowIds.add(id); else overflowIds.delete(id);
    save();
  });
  inner.addEventListener('paste', (ev) => {
    ev.preventDefault();
    document.execCommand('insertText', false, (ev.clipboardData || window.clipboardData).getData('text/plain'));
  });
  inner.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); finishTextEdit(); } });
  inner.addEventListener('blur', () => setTimeout(() => { if (editingText === id && !inner.contains(document.activeElement)) finishTextEdit(); }, 0));
  inner.focus();
  const range = document.createRange();
  range.selectNodeContents(inner);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}
function finishTextEdit() {
  if (!editingText) return;
  editingText = null;
  if (textBefore && JSON.stringify(state) !== textBefore) pushUndo(textBefore);
  textBefore = null;
  save();
  renderStage();
  renderPanel();
  updateStripItem(current);
}

// ── Zdjęcia: przypisywanie ───────────────────────────────────────────────────
let photoTarget = null; // id ramki, do której trafi następne kliknięte zdjęcie

function choosePhotoFor(id) {
  photoTarget = id;
  selected = id;
  if (!state.photos.length) { $('#slotFileInput').click(); return; }
  showTab('photos');
  renderStage(); renderPanel();
  toast('Kliknij zdjęcie na liście albo przeciągnij je na ramkę.');
}

function assignPhoto(elId, photoId) {
  mutate(() => {
    const e = findEl(elId);
    if (!e || e.type !== 'photo') return;
    Object.assign(e, { photo: photoId, graphic: null, useGraphic: false, zoom: 1, ox: 0, oy: 0 });
  });
  selected = elId;
  renderStage(); renderPanel();
}

function placeFromTray(photoId) {
  const page = pageAt(current);
  if (photoTarget && findEl(photoTarget)) { const t = photoTarget; photoTarget = null; return assignPhoto(t, photoId); }
  const sel = selected && findEl(selected);
  if (sel?.type === 'photo' && !sel.photo) return assignPhoto(sel.id, photoId);
  const free = page.elements.find((e) => e.type === 'photo' && !e.photo && !e.graphic);
  if (free) return assignPhoto(free.id, photoId);
  if (sel?.type === 'photo') return assignPhoto(sel.id, photoId);
  // Brak wolnych ramek – dodaj nową
  const [PW, PH] = pageSize(current);
  const meta = photoMeta(photoId);
  const w = 110, h = Math.min(PH - 40, w * meta.h / meta.w);
  const x = current === 'cover' ? coverGeom(state.pages.length).frontX + 53 : (PW - w) / 2;
  const ne = makeEl({ type: 'photo', x: r1(x), y: r1((PH - h) / 2), w, h: r1(h) });
  mutate(() => page.elements.push(ne));
  assignPhoto(ne.id, photoId);
}

function attachDrop(pg) {
  pg.addEventListener('dragover', (ev) => {
    if (![...ev.dataTransfer.types].some((t) => t === 'text/pt-photo' || t === 'Files')) return;
    ev.preventDefault();
    pg.querySelectorAll('.drop-ok').forEach((n) => n.classList.remove('drop-ok'));
    ev.target.closest('.el-photo')?.classList.add('drop-ok');
  });
  pg.addEventListener('dragleave', () => pg.querySelectorAll('.drop-ok').forEach((n) => n.classList.remove('drop-ok')));
  pg.addEventListener('drop', async (ev) => {
    ev.preventDefault();
    const node = ev.target.closest('.el-photo');
    let id = ev.dataTransfer.getData('text/pt-photo');
    if (!id) {
      const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith('image/') || isHeicFile(f));
      if (!files.length) return;
      id = (await uploadFiles(files))[0]?.id;
    }
    if (!id) return;
    if (node) assignPhoto(node.dataset.id, id); else placeFromTray(id);
  });
}

// ── Lista stron ──────────────────────────────────────────────────────────────
function renderStrip() {
  const strip = $('#strip');
  strip.innerHTML = '';
  ['cover', ...state.pages.map((_, i) => i)].forEach((key) => strip.append(stripItem(key)));
  strip.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}
function stripItem(key) {
  const [w, h] = pageSize(key);
  const tw = key === 'cover' ? 76 : 40;
  const k = tw / w;
  const thumb = el('span', { class: 'thumb', style: { width: `${tw}px`, height: `${h * k}px` } });
  const scaler = el('span', { class: 'scaler', style: { transform: `scale(${k / MM_PX})` } });
  scaler.append(buildPage(key, { mode: 'thumb' }));
  thumb.append(scaler);
  const over = pageAt(key).elements.some((e) => overflowIds.has(e.id));
  return el('button', { type: 'button', class: 'page-tab', 'data-key': key, 'aria-current': String(current === key), onClick: () => goTo(key) },
    thumb, el('span', { class: 'label' }, pageLabel(key), over ? el('small', { text: 'Za długi tekst' }) : null));
}
function updateStripItem(key) {
  const old = $(`#strip [data-key="${key}"]`);
  if (old) old.replaceWith(stripItem(key));
}
function goTo(key) {
  if (key !== 'cover' && (key < 0 || key >= state.pages.length)) return;
  if (editingText) finishTextEdit();
  const prev = current;
  current = key;
  selected = null; cropMode = null; photoTarget = null;
  renderStage(); renderPanel();
  updateStripItem(prev); updateStripItem(current);
  $(`#strip [data-key="${current}"]`)?.scrollIntoView({ block: 'nearest' });
}

// ── Panel ────────────────────────────────────────────────────────────────────
function showTab(name) {
  for (const t of ['page', 'photos', 'extras']) {
    $(`#tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`#body-${t}`).hidden = t !== name;
  }
}
const group = (title, ...ch) => el('div', { class: 'group' }, title ? el('h3', { text: title }) : null, ...ch);
// Długie sekcje (wzory, grafiki) na telefonie są zwinięte – inaczej panel pod okładką ciągnie się w nieskończoność.
// Stan rozwinięcia pamiętamy między przerysowaniami panelu.
const foldOpen = {};
function foldGroup(key, title, ...ch) {
  const d = el('details', { class: 'group fold' }, el('summary', {}, el('h3', { text: title })), ...ch);
  d.open = foldOpen[key] ?? !window.matchMedia('(max-width: 900px)').matches;
  d.addEventListener('toggle', () => { foldOpen[key] = d.open; });
  return d;
}

function swatches(value, onPick, label, colors = PALETTE) {
  const row = el('div', { class: 'swatches', role: 'group', 'aria-label': label });
  colors.forEach((c) => row.append(el('button', {
    type: 'button', class: 'swatch', style: { background: c }, 'aria-pressed': String((value || '').toLowerCase() === c.toLowerCase()),
    'aria-label': `Kolor ${c}`, onClick: () => onPick(c),
  })));
  // „Pokaż paletę kolorów” – pełna siatka + dowolny kolor
  const more = el('details', { class: 'palette-more' });
  if (value && !colors.some((c) => c.toLowerCase() === value.toLowerCase())) more.open = true;
  more.append(el('summary', { text: 'Pokaż paletę kolorów' }));
  const grid = el('div', { class: 'palette-grid', role: 'group', 'aria-label': `${label} – paleta` });
  FULL_PALETTE.forEach((c) => grid.append(el('button', { type: 'button', class: 'swatch', style: { background: c }, 'aria-pressed': String((value || '').toLowerCase() === c.toLowerCase()), 'aria-label': `Kolor ${c}`, title: c, onClick: () => onPick(c) })));
  const custom = el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#ffffff', 'aria-label': `${label} – dowolny kolor` });
  custom.addEventListener('change', () => onPick(custom.value));
  more.append(grid, el('label', { class: 'palette-custom' }, custom, el('span', { text: 'Dowolny kolor' })));
  row.append(more);
  return row;
}

function seg(options, value, onPick, label) {
  const s = el('div', { class: 'seg', role: 'group', 'aria-label': label });
  options.forEach(([k, n]) => s.append(el('button', { type: 'button', 'aria-pressed': String(value === k), text: n, onClick: () => onPick(k) })));
  return s;
}

function liveRange(label, attrs, get, set) {
  const id = 'r' + uid();
  const r = el('input', { type: 'range', id, ...attrs, value: String(get()) });
  let before = null;
  // Etykieta „… (%)” pokazuje bieżącą wartość, np. „Wielkość wzoru: 100%”
  const pct = label.endsWith(' (%)');
  const text = () => (pct ? `${label.slice(0, -4)}: ${r.value}%` : label);
  const lab = el('label', { class: 'note', for: id, text: text() });
  r.addEventListener('input', () => { if (!before) before = JSON.stringify(state); set(+r.value); lab.textContent = text(); renderStage(); });
  r.addEventListener('change', () => { if (before && JSON.stringify(state) !== before) { pushUndo(before); save(); updateStripItem(current); } before = null; });
  return [lab, r];
}

function renderPanel() {
  const body = $('#body-page');
  const key = `${current}|${selected || ''}`;
  const keepScroll = body.dataset.key === key ? body.scrollTop : 0;
  body.innerHTML = '';
  body.dataset.key = key;
  const e = selected && findEl(selected);
  $('#tab-page').textContent = e ? 'Element' : current === 'cover' ? 'Okładka' : 'Strona';
  if (e) renderElementPanel(body, e);
  else if (current === 'cover') renderCoverPanel(body);
  else renderPagePanel(body);
  body.scrollTop = keepScroll;
}

function layerButtons(e) {
  const page = pageAt(current);
  const move = (to) => mutate(() => {
    const i = page.elements.indexOf(e);
    page.elements.splice(i, 1);
    if (to === 'top') page.elements.push(e);
    else if (to === 'bottom') page.elements.unshift(e);
    else page.elements.splice(clamp(i + to, 0, page.elements.length), 0, e);
  });
  return group('Warstwa', el('div', { class: 'row' },
    el('button', { type: 'button', class: 'btn btn-small', text: 'Na wierzch', onClick: () => move('top') }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Wyżej', onClick: () => move(1) }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Niżej', onClick: () => move(-1) }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Na spód', onClick: () => move('bottom') })));
}

function duplicateSelected() {
  const e = selected && findEl(selected);
  if (!e || e.type === 'title') return;
  const c = { ...JSON.parse(JSON.stringify(e)), id: uid(), x: r1(e.x + 6), y: r1(e.y + 6) };
  delete c.role;
  mutate(() => pageAt(current).elements.push(c));
  selected = c.id;
  renderStage(); renderPanel();
}

function renderElementPanel(body, e) {
  const titles = { photo: e.graphic || e.useGraphic ? 'Grafika' : 'Zdjęcie', text: e.role === 'year' ? 'Rok' : e.role === 'country' ? 'Nazwa kraju' : 'Tekst', title: isOcc() ? 'Napis' : 'Nazwa kierunku', shape: `Kształt: ${SHAPES[e.shape]?.name || ''}`, sticker: e.lib === 'okladki' ? 'Grafika' : 'Naklejka' };
  body.append(el('div', { class: 'panel-head' },
    el('h2', { text: titles[e.type] }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Gotowe', onClick: () => { if (editingText) finishTextEdit(); selected = null; cropMode = null; renderStage(); renderPanel(); } })));

  if (e.type === 'sticker' && e.lib === 'okladki') {
    body.append(group('Zamień grafikę', graphicsGrid(e.src, (name) => replaceGraphic(e, name))));
  }
  if (e.type === 'photo') {
    if (current === 'cover') {
      if (!e.photo && !e.graphic && !e.useGraphic) {
        // Puste pole: dwa wyraźne przyciski zamiast przełącznika
        body.append(group('Co ma być w polu', el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn btn-primary', text: 'Dodaj zdjęcie', onClick: () => choosePhotoFor(e.id) }),
          el('button', { type: 'button', class: 'btn', text: 'Wybierz grafikę', onClick: () => mutate(() => { e.useGraphic = true; }) }))));
      } else {
        body.append(group('Co ma być w polu', seg([['photo', 'Zdjęcie'], ['graphic', 'Grafika']], e.graphic || e.useGraphic ? 'graphic' : 'photo', (k) => mutate(() => {
          if (k === 'graphic') { e.useGraphic = true; e.photo = null; } else { e.useGraphic = false; e.graphic = null; }
        }), 'Zdjęcie czy grafika')));
      }
    }
    if (current === 'cover' && (e.graphic || e.useGraphic)) {
      const grid = graphicsGrid(e.graphic, (name) => mutate(() => { e.graphic = name; e.photo = null; }));
      body.append(group('Wybierz grafikę', grid));
    } else if (e.photo) {
      body.append(group('Kadr',
        el('p', { class: 'hint', text: 'Przeciągnij zdjęcie, żeby ustawić kadr. Ramkę przesuniesz różowym uchwytem nad nią.' }),
        ...liveRange('Powiększenie zdjęcia', { min: '1', max: '3', step: '0.05' }, () => e.zoom || 1, (v) => { e.zoom = v; }),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień zdjęcie', onClick: () => choosePhotoFor(e.id) }),
          el('button', { type: 'button', class: 'btn btn-small', text: 'Wyjmij zdjęcie', onClick: () => mutate(() => { e.photo = null; }) }))));
    } else {
      body.append(group('', el('button', { type: 'button', class: 'btn btn-primary btn-small', text: 'Wstaw zdjęcie', onClick: () => choosePhotoFor(e.id) })));
    }
    if (current !== 'cover') {
      body.append(group('Kształt ramki', seg(Object.entries(FRAME_SHAPES), e.shape, (k) => mutate(() => { e.shape = k; }), 'Kształt ramki')));
      body.append(group('Obramowanie', seg([[0, 'Brak'], [1.2, 'Cienkie'], [3.5, 'Grube']], e.border, (k) => mutate(() => { e.border = k; }), 'Obramowanie'),
        e.border > 0 ? swatches(e.borderColor, (c) => mutate(() => { e.borderColor = c; }), 'Kolor obramowania') : null));
    }
  }

  if (e.type === 'text' || e.type === 'title') {
    if (e.type === 'text' && e.role === 'country') {
      body.append(group('', el('p', { class: 'note', text: `Nazwa kraju pod nazwą miejsca (${coverName()}). Zmienia się razem z językiem napisu. Możesz zmienić jej czcionkę, kolor, wielkość i położenie albo ją usunąć.` })));
      body.append(group('Czcionka', fontPicker(e.font, (k) => mutate(() => { e.font = k; }))));
    } else if (e.type === 'text') {
      if (editingText !== e.id) body.append(group('', el('button', { type: 'button', class: 'btn btn-small btn-primary', text: e.role === 'year' ? 'Zmień rok' : 'Edytuj tekst', onClick: () => startTextEdit(e.id) })));
      else body.append(group('', el('p', { class: 'note', text: 'Piszesz na stronie. Kliknij obok albo naciśnij Esc, żeby skończyć.' })));
      body.append(group('Czcionka', fontPicker(e.font, (k) => mutate(() => { e.font = k; }))));
    } else {
      if (isOcc()) body.append(group('Napis', placeEditor()));
      else body.append(group('', el('p', { class: 'note', text: `Napis pochodzi z wybranego kierunku (${titleText()}). Możesz zmienić jej czcionkę, kolor, wielkość i położenie.` })));
      body.append(group('Czcionka', fontPicker(e.font || 'display', (k) => mutate(() => { e.font = k; fitTitleBox(e); }))));
      body.append(group('', seg([[true, 'WIELKIE LITERY'], [false, 'Zwykłe litery']], e.upper !== false, (k) => mutate(() => { e.upper = k; fitTitleBox(e); }), 'Wielkość liter')));
    }
    body.append(group('Wielkość liter', ...liveRange('Wielkość', { min: '2.5', max: '40', step: '0.5' }, () => e.size, (v) => { e.size = v; })));
    body.append(group('Kolor tekstu', swatches(e.color, (c) => mutate(() => {
      // rok idzie za kolorem nazwy kraju, dopóki nie ma własnego koloru
      if (e.type === 'title') { const y = state.cover.elements.find((x) => x.role === 'year'); if (y && y.color === e.color) y.color = c; }
      e.color = c;
    }), 'Kolor tekstu')));
    body.append(group('Wyrównanie', seg([['left', 'Do lewej'], ['center', 'Środek'], ['right', 'Do prawej']], e.align, (k) => mutate(() => { e.align = k; }), 'Wyrównanie')));
    if (e.type === 'text' && e.font === 'sans') body.append(group('', seg([[false, 'Zwykły'], [true, 'Pogrubiony']], e.bold, (k) => mutate(() => { e.bold = k; }), 'Grubość')));
    if (overflowIds.has(e.id)) body.append(el('p', { class: 'note warn', text: 'Tekst się nie mieści w polu. Powiększ pole uchwytami albo zmniejsz litery.' }));
  }

  if (e.type === 'shape') {
    body.append(group('Kolor', swatches(e.color, (c) => mutate(() => { e.color = c; }), 'Kolor kształtu')));
    const kinds = el('div', { class: 'shapes', role: 'group', 'aria-label': 'Rodzaj kształtu' });
    Object.entries(SHAPES).forEach(([k, sh]) => {
      const icon = el('span', { 'aria-hidden': 'true' });
      icon.innerHTML = shapeSvg(k, e.color);
      kinds.append(el('button', { type: 'button', class: 'shape-btn', 'aria-pressed': String(e.shape === k), 'aria-label': sh.name, onClick: () => mutate(() => { e.shape = k; }) }, icon, sh.name));
    });
    body.append(group('Rodzaj', kinds));
    body.append(group('Krycie', ...liveRange('Krycie', { min: '10', max: '100', step: '5' }, () => e.opacity ?? 100, (v) => { e.opacity = v; })));
  }

  if (current !== 'cover') {
    body.append(group('Obrót', ...liveRange('Obrót (stopnie)', { min: '-180', max: '180', step: '1' }, () => e.rot || 0, (v) => { e.rot = v; })));
    body.append(layerButtons(e));
  }
  if (e.type !== 'title') {
    body.append(group('', el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn btn-small', text: 'Duplikuj', onClick: duplicateSelected }),
      el('button', { type: 'button', class: 'btn btn-small btn-danger', text: 'Usuń element', onClick: deleteSelected }))));
  }
}

function deleteSelected() {
  const page = pageAt(current);
  const e = selected && findEl(selected);
  if (!e || e.type === 'title') return;
  mutate(() => { page.elements.splice(page.elements.indexOf(e), 1); });
  selected = null; cropMode = null;
  renderStage(); renderPanel();
}

function layoutMini(L) {
  const mini = el('span', { class: 'mini', 'aria-hidden': 'true' });
  L.els().forEach((s) => mini.append(el('i', {
    class: s.type === 'text' ? 't' : '',
    style: { left: `${s.x / PAGE_W * 100}%`, top: `${s.y / PAGE_H * 100}%`, width: `${s.w / PAGE_W * 100}%`, height: `${s.type === 'text' ? 3 : s.h / PAGE_H * 100}%`, borderRadius: s.shape === 'circle' ? '50%' : s.shape === 'arch' ? '50% 50% 0 0' : '' },
  })));
  return mini;
}

// Nowy układ: ramki i teksty z szablonu, zdjęcia i teksty przenoszone po kolei,
// kształty i naklejki zostają na miejscu.
function applyLayout(L) {
  const page = pageAt(current);
  mutate(() => {
    const photos = page.elements.filter((e) => e.type === 'photo' && e.photo).map((e) => e.photo);
    const texts = page.elements.filter((e) => e.type === 'text' && e.text).map((e) => e.text);
    const keep = page.elements.filter((e) => e.type === 'shape' || e.type === 'sticker');
    const fresh = L.els().map(makeEl);
    fresh.filter((e) => e.type === 'photo').forEach((e) => { e.photo = photos.shift() || null; });
    fresh.filter((e) => e.type === 'text').forEach((e) => { e.text = texts.shift() || ''; });
    page.elements = [...fresh, ...keep];
    page.layout = L.id;
    if (photos.length || texts.length) toast('Nie wszystko się zmieściło w nowym układzie. Zdjęcia dalej są na liście w zakładce Zdjęcia.');
  });
  selected = null;
  renderStage(); renderPanel();
}

function renderPagePanel(body) {
  const page = pageAt(current);
  const grid = el('div', { class: 'layouts', role: 'group', 'aria-label': 'Układ strony' });
  LAYOUTS.forEach((L) => grid.append(el('button', { type: 'button', class: 'layout-btn', 'aria-pressed': String(page.layout === L.id), onClick: () => applyLayout(L) }, layoutMini(L), L.name)));
  body.append(group('Układ strony', el('p', { class: 'note', text: 'Po wybraniu układu każdą ramkę i tekst możesz dalej przesuwać, powiększać i zmieniać.' }), grid));
  body.append(group('Kolor tła strony', swatches(page.bg, (c) => mutate(() => { page.bg = c; }), 'Kolor tła')));
  body.append(group('Strona', el('div', { class: 'row' },
    el('button', { type: 'button', class: 'btn btn-small', text: 'Tło na wszystkie strony', onClick: () => mutate(() => state.pages.forEach((p) => { p.bg = page.bg; }), { full: true }) }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Wyczyść stronę', onClick: () => mutate(() => { state.pages[current] = { ...newPage(page.layout), id: page.id, bg: page.bg }; }) }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień z następną', disabled: current >= state.pages.length - 1, onClick: () => swapPages(current, current + 1) }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Zamień z poprzednią', disabled: current === 0, onClick: () => swapPages(current, current - 1) }))));
}

function swapPages(a, b) {
  mutate(() => { [state.pages[a], state.pages[b]] = [state.pages[b], state.pages[a]]; }, { full: true });
  goTo(b);
}

// Siatka wzorów (ponad 200 podglądów z maską) jest budowana tylko wtedy, gdy zmieni się to, co na niej widać
// (kolor tła/wzoru, filtr, ukryty wzór tej okładki). Przy zwykłych zmianach przenosimy gotowe przyciski
// i przestawiamy tylko zaznaczenie – wcześniej każda zmiana na okładce przerysowywała całą siatkę (wolny edytor).
let patternGridCache = null;
// Miniatura wzoru = wycinek przodu okładki (pionowy jak książka), w tej skali co na okładce,
// a kolor wzoru zawsze wyraźnie odcina się od tła – żeby od razu było widać, co to za wzór.
function thumbPatternStyle(name, c) {
  let color = c.patternColor || null;
  const bg = hexRgb(c.bg) || [255, 255, 255];
  if (color && hexRgb(color) && contrast(hexRgb(color), bg) < 2.2) color = contrast(hexRgb(titleColor()) || [69, 51, 46], bg) >= 2.2 ? titleColor() : '#45332E';
  const src = lightSrc('wzory', name, 's');
  if (isFullPattern(name)) {
    // cały wzór = cała okładka (tył + grzbiet + przód); pokazujemy prawą część, czyli przód
    return patternStyle(src, color, 'auto 100%', 1, true, 'right center');
  }
  const mmSize = patternMM(name) || 40;
  return patternStyle(src, color, `${Math.max(12, (mmSize / 216) * 100).toFixed(1)}% auto`);
}
function patternGrid(c) {
  const extra = c.pattern && patternHidden(c.pattern) ? c.pattern : '';
  const key = [c.bg, c.patternColor || '', patternFilter, extra, media.wzory.length].join('|');
  if (!patternGridCache || patternGridCache.key !== key) {
    const grid = el('div', { class: 'patterns', role: 'group', 'aria-label': 'Wzór okładki' });
    grid.append(el('button', { type: 'button', class: 'pattern-btn', 'data-pattern': '', 'aria-pressed': 'false', onClick: () => mutate(() => { state.cover.pattern = null; }) }, el('span', { class: 'pname', text: 'Brak' })));
    media.wzory.filter((name) => name === extra || (!patternHidden(name) && (patternFilter === 'all' || patternCat(name) === patternFilter))).forEach((name) => grid.append(el('button', {
      type: 'button', class: 'pattern-btn', 'data-pattern': name, 'aria-pressed': 'false', 'aria-label': `Wzór ${name}`,
      style: { backgroundColor: c.bg, position: 'relative' },
      onClick: () => mutate(() => { const cv = state.cover; cv.pattern = name; cv.patternOpacity = 100; const d = patternMM(name); if (d) cv.patternSize = d; else if (cv.patternSize > 150) cv.patternSize = 40; }),
    }, el('span', { style: { position: 'absolute', inset: '0', borderRadius: 'inherit', ...thumbPatternStyle(name, c) } }))));
    patternGridCache = { key, grid };
  }
  const cur = c.pattern || '';
  patternGridCache.grid.querySelectorAll('.pattern-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pattern === cur)));
  return patternGridCache.grid;
}

function renderCoverPanel(body) {
  const c = state.cover;
  body.append(group('', el('p', { class: 'note', text: `Album: ${albumLabel()}, ${state.pages.length} stron. Kliknij ${isOcc() ? 'napis' : 'nazwę'}, rok albo pole na środku, żeby je zmienić.` })));
  if (c.template) {
    const t = c.elements.find((e) => e.type === 'title'), y = c.elements.find((e) => e.role === 'year');
    body.append(group('Gotowa okładka',
      el('p', { class: 'note', text: `Wybrana okładka: „${c.template.name}”. Kolor poniżej to kolor tyłu i grzbietu.` }),
      seg([[false, 'Pokaż nazwę i rok'], [true, 'Ukryj nazwę i rok']], !!t?.hidden, (k) => mutate(() => { if (t) t.hidden = k; if (y) y.hidden = k; }), 'Napis na okładce'),
      el('button', { type: 'button', class: 'btn btn-small', text: 'Zamiast tego zaprojektuj własną okładkę', onClick: () => mutate(() => { delete c.template; if (t) t.hidden = false; if (y) y.hidden = false; }, { full: true }) })));
  }
  if (!isOcc()) body.append(group('Okładka od zera', el('p', { class: 'note', text: 'Jasne tło, wzór, nazwa i rok, a na środku puste pole na zdjęcie albo grafikę. (Cofniesz to strzałką w górnym pasku.)' }),
    el('button', { type: 'button', class: 'btn btn-small', text: 'Zacznij okładkę od zera', onClick: () => startBlankCover() })));
  body.append(group(isOcc() ? 'Napis na okładce' : 'Miasto lub region (opcjonalnie)', placeEditor()));
  if (!isOcc()) body.append(group('Napis na okładce', seg([['en', `Angielski (${COUNTRIES_EN[state.dest]})`], ['pl', `Polski (${COUNTRIES[state.dest]})`]], state.lang === 'pl' ? 'pl' : 'en', (k) => setLang(k), 'Język nazwy kraju')));
  body.append(group('Kolor okładki', swatches(c.bg, (v) => mutate(() => { c.bg = v; }), 'Kolor okładki', [...COVER_COLORS, '#FFFFFF', '#45332E'])));
  const cats = PATTERN_CATS.filter(([k]) => media.wzory.some((n) => !patternHidden(n) && patternCat(n) === k));
  if (patternFilter == null) patternFilter = cats[0]?.[0] || 'all';
  const grid = patternGrid(c);
  const chips = el('div', { class: 'chips pattern-cats', role: 'group', 'aria-label': 'Rodzaj wzoru' });
  [['all', 'Wszystkie'], ...cats].forEach(([k, label]) => chips.append(el('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(patternFilter === k), text: label,
    onClick: () => { patternFilter = k; renderPanel(); },
  })));
  const wz = foldGroup('wzory', 'Wzór okładki', chips, grid);
  if (!media.wzory.length) wz.append(el('p', { class: 'note', text: 'Brak wzorów. Wgraj pliki do folderu assets/wzory na serwerze, a pojawią się tutaj.' }));
  if (c.pattern) {
    const pc = swatches(c.patternColor || '', (v) => mutate(() => { c.patternColor = v; }), 'Kolor wzoru');
    pc.prepend(el('button', { type: 'button', class: 'btn btn-small', 'aria-pressed': String(!c.patternColor), text: 'Oryginalny', onClick: () => mutate(() => { c.patternColor = null; }) }));
    wz.append(el('h3', { text: 'Kolor wzoru', style: { margin: '6px 0 0', fontSize: '15px' } }), pc);
    if (isFullPattern(c.pattern)) wz.append(...liveRange('Wielkość wzoru (%)', { min: '100', max: '400', step: '5' }, () => c.patternZoom ?? 100, (v) => { c.patternZoom = v; }));
    else if (patternMM(c.pattern)) {
      // Kafelek z domyślnym rozmiarem: suwak w %, 100% = rozmiar z pliku
      const base = patternMM(c.pattern);
      wz.append(...liveRange('Wielkość wzoru (%)', { min: '10', max: '300', step: '5' }, () => Math.round((c.patternSize / base) * 100), (v) => { c.patternSize = (base * v) / 100; }));
    } else wz.append(...liveRange('Wielkość wzoru', { min: '10', max: '150', step: '1' }, () => c.patternSize, (v) => { c.patternSize = v; }));
    wz.append(...liveRange('Widoczność wzoru', { min: '10', max: '100', step: '5' }, () => c.patternOpacity ?? 100, (v) => { c.patternOpacity = v; }));
  }
  body.append(wz);
  const sp = spineOf();
  const spineGroup = group('Napis na grzbiecie',
    el('p', { class: 'note', text: `Na grzbiecie: „${titleText()}  ${yearText()}”. Kolor domyślnie jak nazwa kraju z przodu.` }),
    el('h3', { text: 'Czcionka', style: { margin: '4px 0 0', fontSize: '14px' } }),
    fontPicker(sp.font, (k) => mutate(() => { spineOf().font = k; })),
    el('h3', { text: 'Ułożenie', style: { margin: '4px 0 0', fontSize: '14px' } }),
    seg([['start', 'U góry'], ['center', 'Na środku'], ['end', 'Na dole']], sp.pos, (k) => mutate(() => { spineOf().pos = k; }), 'Ułożenie napisu na grzbiecie'),
    el('h3', { text: 'Kolor', style: { margin: '4px 0 0', fontSize: '14px' } }));
  const spc = swatches(sp.color || '', (v) => mutate(() => { spineOf().color = v; }), 'Kolor napisu na grzbiecie');
  spc.prepend(el('button', { type: 'button', class: 'btn btn-small', 'aria-pressed': String(!sp.color), text: 'Jak tytuł', onClick: () => mutate(() => { spineOf().color = null; }) }));
  spineGroup.append(spc);
  spineGroup.id = 'spineGroup';
  body.append(spineGroup);
  if (!c.elements.some((e) => e.type === 'photo')) {
    body.append(group('', el('button', { type: 'button', class: 'btn btn-small', text: 'Dodaj pole na zdjęcie', onClick: () => addElement('photo') })));
  }
  body.append(foldGroup('grafiki', 'Grafiki na okładkę', el('p', { class: 'note', text: 'Kliknij grafikę, żeby dodać ją na przód. Potem możesz ją przesuwać, zmniejszać, obracać albo usunąć.' }), graphicsGrid(null, addGraphic)));
  if (isAdmin) body.append(group('Panel admina', el('p', { class: 'note', text: 'Zapisz tę okładkę jako gotowy projekt. Klient wybierze ją przed edytorem i będzie mógł zmienić każdy element.' }),
    el('button', { type: 'button', class: 'btn btn-primary btn-small', text: 'Zapisz jako gotową okładkę', onClick: saveAsReadyCover })));
}

// ── Grafiki na okładkę (pliki z assets/okladki) jako swobodne elementy ──────
function graphicsGrid(active, onPick, lib = 'okladki') {
  const info = infoOf(lib), f = mediaFilter[lib], all = media[lib];
  const catOf = (n) => info[n]?.cat || null;
  const wrap = el('div', { class: 'gfx-wrap' });
  const grid = el('div', { class: lib === 'naklejki' ? 'stickers' : 'graphics', role: 'group', 'aria-label': lib === 'naklejki' ? 'Naklejki' : 'Grafiki' });
  const cats = el('div', { class: 'chips pattern-cats', role: 'group', 'aria-label': 'Kategoria' });
  const cols = el('div', { class: 'gfx-colors', role: 'group', 'aria-label': 'Kolor' });
  const fill = () => {
    cats.innerHTML = ''; cols.innerHTML = ''; grid.innerHTML = '';
    const usedCats = GFX_CATS.filter(([k]) => all.some((n) => catOf(n) === k));
    if (f.cat == null) f.cat = usedCats[0]?.[0] || 'all';
    if (usedCats.length) [['all', 'Wszystkie'], ...usedCats].forEach(([k, label]) => cats.append(el('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(f.cat === k), text: label, onClick: () => { f.cat = k; fill(); },
    })));
    const base = all.filter((n) => n === active || (!gfxHidden(n, lib) && (f.cat === 'all' || catOf(n) === f.cat)));
    const avail = GFX_COLORS.filter(([k]) => base.some((n) => info[n]?.colors?.includes(k)));
    if (f.color && !avail.some(([k]) => k === f.color)) f.color = null;
    avail.forEach(([k, label, hex]) => cols.append(el('button', {
      type: 'button', class: 'gfx-dot', title: label, 'aria-label': `Kolor: ${label}`, 'aria-pressed': String(f.color === k), style: { background: hex },
      onClick: () => { f.color = f.color === k ? null : k; fill(); },
    })));
    const list = base.filter((n) => !f.color || info[n]?.colors?.includes(f.color));
    if (!all.length) grid.append(el('p', { class: 'note', text: lib === 'naklejki' ? 'Brak naklejek.' : 'Brak grafik. Wgraj je w panelu admina (Wzory i grafiki).' }));
    list.forEach((name) => grid.append(el('button', {
      type: 'button', class: lib === 'naklejki' ? 'sticker-btn' : null, 'aria-pressed': lib === 'naklejki' ? null : String(active === name), 'aria-label': `${lib === 'naklejki' ? 'Naklejka' : 'Grafika'} ${name}`, onClick: () => onPick(name),
    }, el('img', { src: lightSrc(lib, name, 's'), alt: '', loading: 'lazy' }))));
  };
  fill();
  wrap.append(cats, cols, grid);
  return wrap;
}
function imageRatio(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalHeight / i.naturalWidth || 1); i.onerror = () => res(1); i.src = src; });
}
async function addGraphic(name) {
  const g = coverGeom(state.pages.length);
  const ratio = await imageRatio(lightSrc('okladki', name, 's'));
  let w = 120, h = w * ratio;
  if (h > 170) { h = 170; w = h / ratio; }
  let gx = g.frontX + g.visW / 2 - w / 2, gy = COVER_H * 0.62 - h / 2;
  for (let i = 0; i < 8 && state.cover.elements.some((o) => Math.abs(o.x - gx) < 4 && Math.abs(o.y - gy) < 4); i++) { gx += 10; gy += 10; }
  const e = makeEl({ type: 'sticker', lib: 'okladki', src: name, x: r1(gx), y: r1(gy), w: r1(w), h: r1(h) });
  mutate(() => state.cover.elements.push(e));
  selected = e.id;
  renderStage(); renderPanel();
}
async function replaceGraphic(e, name) {
  const ratio = await imageRatio(lightSrc('okladki', name, 's'));
  mutate(() => { const cx = e.x + e.w / 2, cy = e.y + e.h / 2; const area = e.w * e.h; e.w = r1(Math.sqrt(area / ratio)); e.h = r1(e.w * ratio); e.x = r1(cx - e.w / 2); e.y = r1(cy - e.h / 2); e.src = name; });
  renderStage(); renderPanel();
}

// ── Admin: zapis okładki jako gotowego projektu ─────────────────────────────
let isAdmin = false;
function adminToken() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^sb-.*-auth-token$/.test(k)) return JSON.parse(localStorage.getItem(k))?.access_token || null;
    }
  } catch {}
  return null;
}
async function checkAdmin() {
  const t = adminToken();
  if (!t || window.PT_MEDIA) return;
  try { const r = await fetch(`${API_BASE}/api/admin/gotowe-okladki`, { headers: { Authorization: `Bearer ${t}` } }); isAdmin = r.ok; } catch { isAdmin = false; }
  if (isAdmin && state && current === 'cover') renderPanel();
}
// Podgląd przodu okładki (JPG) – rysowany w przeglądarce z tego samego HTML co druk
// assets: zdjęcia i grafiki gotowe z buildPrintHtml (miniatura do koszyka) – wtedy niczego nie wczytujemy drugi raz
async function coverFrontPreview(hideTitle, { outW = 900, quality = 0.88, assets = null } = {}) {
  const c = state.cover;
  const printMedia = assets ? assets.printMedia : new Map();
  if (!assets) {
  for (const e of c.elements) {
    if (e.type === 'sticker') { const lib = e.lib === 'okladki' ? 'okladki' : 'naklejki'; printMedia.set(lib + '/' + e.src, await mediaDataUrl(lib, e.src)); }
    if (e.type === 'photo' && e.graphic) printMedia.set('okladki/' + e.graphic, await mediaDataUrl('okladki', e.graphic));
  }
  if (c.pattern) printMedia.set('wzory/' + c.pattern, await mediaDataUrl('wzory', c.pattern));
  if (c.template) printMedia.set('template', await toDataUrl(await (await fetch(c.template.url)).blob()));
  }
  const hidden = c.elements.filter((e) => hideTitle && (e.type === 'title' || e.role === 'year'));
  const was = hidden.map((e) => e.hidden);
  hidden.forEach((e) => { e.hidden = true; });
  let page;
  try { page = buildPage('cover', { mode: 'print', printImgs: assets ? assets.printImgs : new Map(), printMedia }); } finally { hidden.forEach((e, i) => { e.hidden = was[i]; }); }
  const g = coverGeom(state.pages.length);
  const fw = g.W - g.frontX, PX = 96 / 25.4;
  const wrap = document.createElement('div');
  wrap.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  wrap.style.cssText = `width:${fw}mm;height:${COVER_H}mm;position:relative;overflow:hidden`;
  const st = document.createElement('style');
  st.textContent = (await embeddedFontCss()) + PRINT_CSS;
  const inner = document.createElement('div');
  inner.style.cssText = `position:absolute;left:-${g.frontX}mm;top:0`;
  inner.append(page);
  wrap.append(st, inner);
  const W = Math.round(fw * PX), H = Math.round(COVER_H * PX);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="100%" height="100%">${new XMLSerializer().serializeToString(wrap)}</foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  await new Promise((r) => setTimeout(r, 300));
  const cv = document.createElement('canvas');
  cv.width = outW; cv.height = Math.round(outW * H / W);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = c.bg || '#FFFFFF'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', quality);
}
function saveAsReadyCover() {
  const opts = Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1], 'pl')).map(([k, n]) => el('option', { value: k, text: n, selected: k === state.dest }));
  modal((box, close) => {
    const name = el('input', { class: 'field', maxlength: '80', placeholder: 'np. Brzoskwiniowe paski' });
    const kraj = el('select', { class: 'field' }, el('option', { value: '*', text: 'Wszystkie kraje' }), ...opts);
    const msg = el('p', { class: 'note' });
    const btn = el('button', { type: 'button', class: 'btn btn-primary', text: 'Zapisz' });
    btn.addEventListener('click', async () => {
      btn.disabled = true; msg.textContent = 'Zapisuję…';
      try {
        const all = kraj.value === '*';
        const preview = await coverFrontPreview(all);
        const g = coverGeom(state.pages.length);
        const design = JSON.parse(JSON.stringify(state.cover));
        delete design.template; delete design.readyId; delete design.collection;
        design.elements.forEach((e) => { if (e.type === 'photo') e.photo = null; });
        const r = await fetch(`${API_BASE}/api/admin/gotowe-okladki/projekt`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken()}` },
          body: JSON.stringify({ country: kraj.value, name: name.value.trim(), bg: state.cover.bg, preview, design, geom: { back: g.back, sp: g.sp }, hasTitle: !all }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Błąd ${r.status}`);
        close(); toast('Zapisano gotową okładkę. Znajdziesz ją w panelu admina w „Gotowe okładki”.');
      } catch (err) { console.error(err); msg.textContent = `Nie udało się zapisać: ${err.message}`; btn.disabled = false; }
    });
    box.setAttribute('aria-label', 'Zapisz jako gotową okładkę');
    box.append(el('h2', { text: 'Zapisz jako gotową okładkę' }),
      el('label', { style: { display: 'grid', gap: '6px', margin: '10px 0' } }, el('span', { text: 'Nazwa (widzi ją klient)' }), name),
      el('label', { style: { display: 'grid', gap: '6px', margin: '10px 0' } }, el('span', { text: 'Dla kraju' }), kraj),
      el('p', { class: 'note', text: '„Wszystkie kraje”: nazwa kraju na okładce podmieni się sama na kraj klienta. Zdjęcia z ramek nie są zapisywane – ramki zostaną puste.' }),
      msg,
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', text: 'Anuluj', onClick: close }), btn));
  });
}

// ── Dodatki: tekst, ramka, kształty, naklejki ────────────────────────────────
function addElement(type, extra = {}) {
  const page = pageAt(current);
  const [PW, PH] = pageSize(current);
  const cx = current === 'cover' ? coverGeom(state.pages.length).frontX + coverGeom(state.pages.length).visW / 2 : PW / 2;
  const sizes = { text: [120, 24], photo: [110, 110], shape: [60, 60], sticker: [40, 40] };
  let [w, h] = sizes[type];
  if (type === 'shape' && extra.shape === 'line') { w = 120; h = 1.5; }
  let x = cx - w / 2, y = PH / 2 - h / 2;
  // jeśli w tym miejscu już coś stoi (np. poprzednio dodany element), przesuwamy nowy o 10 mm po skosie
  for (let i = 0; i < 8 && page.elements.some((o) => Math.abs(o.x - x) < 4 && Math.abs(o.y - y) < 4); i++) { x += 10; y += 10; }
  const e = makeEl({ type, x: r1(Math.min(x, PW - w)), y: r1(Math.min(y, PH - h)), w, h, ...(type === 'text' ? { size: 6 } : {}), ...extra });
  mutate(() => page.elements.push(e));
  selected = e.id;
  showTab('page');
  renderStage(); renderPanel();
  if (type === 'text') startTextEdit(e.id);
}

function renderExtras() {
  const add = $('#addGrid');
  add.innerHTML = '';
  add.append(
    el('button', { type: 'button', class: 'add-btn', onClick: () => addElement('text') }, el('span', { class: 'big-t', text: 'T', 'aria-hidden': 'true' }), 'Tekst'),
    el('button', { type: 'button', class: 'add-btn', onClick: () => addElement('photo') }, photoIcon(), 'Ramka na zdjęcie'));
  const shapes = $('#shapeGrid');
  shapes.innerHTML = '';
  Object.entries(SHAPES).forEach(([id, s]) => {
    const icon = el('span', { 'aria-hidden': 'true' });
    icon.innerHTML = id === 'line' ? "<svg viewBox='0 0 100 100' style='width:100%;height:100%'><rect y='46' width='100' height='8' fill='#F2BCC9'/></svg>" : shapeSvg(id, '#F2BCC9');
    shapes.append(el('button', { type: 'button', class: 'shape-btn', 'aria-label': `Dodaj kształt: ${s.name}`, onClick: () => addElement('shape', { shape: id }) }, icon, s.name));
  });
  const holder = $('#stickerGrid');
  holder.classList.remove('stickers');
  holder.innerHTML = '';
  holder.append(graphicsGrid(null, (name) => addElement('sticker', { src: name }), 'naklejki'));
}

// ── Zdjęcia: wgrywanie i lista ───────────────────────────────────────────────
async function uploadFiles(files, onProgress) {
  const status = $('#uploadStatus');
  const added = [];
  if (!files.length) return added;
  // Przy setkach zdjęć prosimy przeglądarkę, żeby nie kasowała ich przy braku miejsca
  navigator.storage?.persist?.().catch(() => {});
  // Kilka zdjęć naraz, a w zasobniku pojawiają się od razu, w kolejności wyboru – można układać, zanim reszta się wczyta
  const slots = new Array(files.length);
  let next = 0, done = 0, flushed = 0, trayTimer = null;
  const flush = () => {
    let any = false;
    while (flushed < slots.length && slots[flushed] !== undefined) {
      if (slots[flushed]) { added.push(slots[flushed]); state.photos.push(slots[flushed]); any = true; }
      flushed++;
    }
    if (!any) return;
    save();
    if (!trayTimer) trayTimer = setTimeout(() => { trayTimer = null; renderTray(); }, files.length > 50 ? 700 : 150);
  };
  const phone = /iPhone|iPad|Android/i.test(navigator.userAgent);
  const workers = Math.min(files.length, phone ? 2 : Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)));
  const t0 = Date.now();
  const show = () => {
    let t = `Wczytuję ${done} z ${files.length}…`;
    if (files.length > 30 && done >= 5) {
      const left = Math.round(((Date.now() - t0) / done) * (files.length - done) / 1000);
      t += left > 90 ? ` (ok. ${Math.round(left / 60)} min)` : left > 5 ? ` (ok. ${left} s)` : '';
      t += ' · możesz już układać';
    }
    status.textContent = t;
  };
  show();
  let failed = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < files.length) {
      const k = next++; const f = files[k];
      try { slots[k] = await processFile(f); } catch (err) {
        console.error(err); slots[k] = null; failed++;
        if (failed <= 3) toast(`Nie udało się wczytać pliku ${f.name}. Spróbuj zapisać go jako JPG.`);
      }
      done++;
      show();
      onProgress?.(done, files.length);
      flush();
    }
  }));
  clearTimeout(trayTimer); trayTimer = null;
  status.textContent = (added.length ? `Dodano ${added.length} zdj.` : '') + (failed > 3 ? ` Nie udało się wczytać ${failed} plików.` : '');
  if (added.length) { save(); renderTray(); }
  return added;
}

// Te same zdjęcia wgrane kilka razy: ta sama nazwa pliku i wymiary (i rozmiar, jeśli znamy). Zostawiamy to użyte w albumie albo pierwsze.
function duplicatePhotos(used) {
  const groups = new Map();
  state.photos.forEach((p) => { const k = `${p.name}|${p.w}|${p.h}|${p.size ?? ''}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); });
  const out = [];
  groups.forEach((g) => { if (g.length < 2) return; const keep = g.find((p) => used.has(p.id)) || g[0]; g.forEach((p) => { if (p !== keep && !used.has(p.id)) out.push(p.id); }); });
  return out;
}
function askRemovePhotos(ids, what) {
  if (!ids.length) return;
  const set = new Set(ids);
  const inAlbum = [state.cover, ...state.pages].reduce((n, p) => n + p.elements.filter((e) => e.type === 'photo' && set.has(e.photo)).length, 0);
  modal((box, close) => {
    box.setAttribute('aria-label', 'Usuwanie zdjęć');
    box.append(
      el('h2', { text: ids.length === 1 ? 'Usunąć to zdjęcie?' : `Usunąć ${what ? what + ' ' : ''}zdjęcia (${ids.length})?` }),
      el('p', { text: (inAlbum ? `${inAlbum === 1 ? 'Jedno z nich jest' : `${inAlbum} z nich jest`} już w albumie – te miejsca zostaną puste. ` : '') + 'Tego nie da się cofnąć.' }),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', text: 'Anuluj', onClick: close }),
        el('button', { type: 'button', class: 'btn btn-primary', text: 'Usuń', onClick: () => { close(); removePhotos(ids); } })));
  });
}
function removePhotos(ids) {
  const set = new Set(ids);
  state.photos = state.photos.filter((p) => !set.has(p.id));
  [state.cover, ...state.pages].forEach((p) => p.elements.forEach((e) => { if (e.type === 'photo' && set.has(e.photo)) e.photo = null; }));
  // Cofanie po usunięciu zdjęć wskazywałoby na pliki, których już nie ma
  undoStack.length = 0; redoStack = []; updateUndoButtons();
  ids.forEach((id) => { const u = viewUrls.get(id); if (u) URL.revokeObjectURL(u); viewUrls.delete(id); db.del(id).catch(() => {}); });
  save();
  renderStage(); renderStrip(); renderTray();
  toast(ids.length === 1 ? 'Usunięto zdjęcie.' : `Usunięto ${ids.length} zdj.`);
}

function renderTray() {
  const tray = $('#tray');
  tray.innerHTML = '';
  if (!state.photos.length) {
    tray.append(el('p', { class: 'note', style: { gridColumn: '1 / -1' }, text: 'Nie masz jeszcze zdjęć. Wgraj je powyżej.' }));
    return;
  }
  const used = new Map();
  [state.cover, ...state.pages].forEach((p) => p.elements.forEach((e) => { if (e.type === 'photo' && e.photo) used.set(e.photo, (used.get(e.photo) || 0) + 1); }));
  const dups = duplicatePhotos(used);
  const unused = state.photos.filter((p) => !used.has(p.id)).map((p) => p.id);
  tray.append(el('div', { class: 'tray-tools' },
    el('span', { text: `${state.photos.length} zdj.` }),
    dups.length ? el('button', { type: 'button', class: 'btn btn-small', text: `Usuń powtórzone (${dups.length})`, onClick: () => askRemovePhotos(dups, 'powtórzone') }) : null,
    unused.length && unused.length < state.photos.length ? el('button', { type: 'button', class: 'btn btn-small', text: `Usuń nieużyte (${unused.length})`, onClick: () => askRemovePhotos(unused, 'nieużyte') }) : null,
    el('button', { type: 'button', class: 'btn btn-small tray-all', text: 'Usuń wszystkie', onClick: () => askRemovePhotos(state.photos.map((p) => p.id), 'wszystkie') })));
  state.photos.forEach((p, idx) => {
    const n = used.get(p.id) || 0;
    const b = el('button', {
      type: 'button', class: 'tray-item', draggable: 'true', 'aria-label': `Zdjęcie ${idx + 1}${n ? ', użyte' : ''}`, title: p.name,
      onClick: () => placeFromTray(p.id),
    }, viewUrls.get(p.id) ? el('img', { src: viewUrls.get(p.id), alt: '', loading: 'lazy', decoding: 'async' }) : null, n ? el('span', { class: 'used', text: n > 1 ? `użyte ×${n}` : 'użyte' }) : null,
      el('span', { class: 'tray-del', role: 'button', tabindex: '0', title: 'Usuń zdjęcie', 'aria-label': 'Usuń zdjęcie', text: '×',
        onClick: (ev) => { ev.stopPropagation(); ev.preventDefault(); askRemovePhotos([p.id]); },
        onKeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.stopPropagation(); ev.preventDefault(); askRemovePhotos([p.id]); } } }));
    b.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData('text/pt-photo', p.id); ev.dataTransfer.effectAllowed = 'copy'; });
    tray.append(b);
  });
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
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  const box = el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  const back = el('div', { class: 'modal-back', onClick: (ev) => { if (ev.target === back) close(); } }, box);
  build(box, close);
  root.innerHTML = '';
  root.append(back);
  document.addEventListener('keydown', onKey);
  (box.querySelector('.btn-primary') || box.querySelector('button'))?.focus();
  return close;
}

// ── Sprawdzenie projektu ─────────────────────────────────────────────────────
function measureAllOverflow() {
  const box = el('div', { style: { position: 'fixed', left: '-30000px', top: '0', visibility: 'hidden' }, 'aria-hidden': 'true' });
  document.body.append(box);
  overflowIds.clear();
  ['cover', ...state.pages.map((_, i) => i)].forEach((key) => {
    const pg = buildPage(key, { mode: 'view' });
    box.append(pg);
    pg.querySelectorAll('.el-text, .el-title').forEach((n) => {
      if (isOverflowing(n)) overflowIds.add(n.dataset.id);
    });
    pg.remove();
  });
  box.remove();
}

function collectIssues() {
  if (editingText) finishTextEdit();
  measureAllOverflow();
  renderStrip();
  const empty = [], lowres = [], overflow = [], blank = [];
  state.pages.forEach((p, i) => {
    let content = 0;
    p.elements.forEach((e) => {
      if (e.type === 'photo') {
        if (!e.photo && !e.graphic) empty.push(i + 1);
        else { content++; const pl = e.photo && placement(e); if (pl && pl.dpi < LOWRES_DPI) lowres.push(i + 1); }
      } else if (e.type === 'text') { if (e.text) content++; } else content++;
      if (overflowIds.has(e.id)) overflow.push(`str. ${i + 1}`);
    });
    if (!content) blank.push(i + 1);
  });
  if (state.cover.elements.some((e) => overflowIds.has(e.id))) overflow.unshift('okładka');
  const u = (a) => [...new Set(a)];
  return { empty: u(empty), lowres: u(lowres), overflow: u(overflow), blank: u(blank) };
}

function issuesModal(issues, okText, onOk) {
  const list = (a) => (a.length > 12 ? a.slice(0, 12).join(', ') + '…' : a.join(', '));
  const items = [];
  if (issues.blank.length) items.push(`Puste strony: ${list(issues.blank)}`);
  const partly = issues.empty.filter((p) => !issues.blank.includes(p));
  if (partly.length) items.push(`Puste ramki na zdjęcia (nie wydrukują się): str. ${list(partly)}`);
  if (issues.lowres.length) items.push(`Zdjęcia w słabej jakości: str. ${list(issues.lowres)}`);
  if (issues.overflow.length) items.push(`Tekst się nie mieści i zostanie ucięty: ${list(issues.overflow)}`);
  if (!items.length) return onOk();
  modal((box, close) => {
    box.setAttribute('aria-label', 'Sprawdź album');
    box.append(el('h2', { text: 'Sprawdź album przed wydrukiem' }), el('ul', {}, items.map((t) => el('li', { text: t }))),
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', text: 'Wróć do edycji', onClick: close }),
        el('button', { type: 'button', class: 'btn btn-primary', text: okText, onClick: () => { close(); onOk(); } })));
  });
}

// ── Podgląd całego albumu ────────────────────────────────────────────────────
function openPreview() {
  if (editingText) finishTextEdit();
  const prevFocus = document.activeElement;
  const body = el('div', { class: 'preview-body' });
  const closeBtn = el('button', { type: 'button', class: 'btn', text: 'Zamknij podgląd' });
  const wrap = el('div', { class: 'preview-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Podgląd albumu' },
    el('div', { class: 'preview-head' }, el('h2', { text: `Podgląd: ${albumLabel()}` }), closeBtn), body);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); prevFocus?.focus?.(); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  const maxW = Math.min(1100, window.innerWidth - 40);
  const holder = (key, k) => {
    const [w, h] = pageSize(key);
    const ph = el('div', { class: 'page-holder', style: { width: `${w * k}px`, height: `${h * k}px` } });
    const sc = el('div', { class: 'scaler', style: { transform: `scale(${k / MM_PX})` } });
    sc.append(buildPage(key, { mode: 'view' }));
    ph.append(sc);
    return ph;
  };
  body.append(holder('cover', maxW / coverW(state.pages.length)), el('span', { class: 'spread-label', text: 'Okładka (tył, grzbiet, przód)' }));
  const k = Math.min(maxW / (2 * PAGE_W), 2.2);
  const n = state.pages.length;
  const blank = () => el('div', { style: { width: `${PAGE_W * k}px`, height: `${PAGE_H * k}px`, background: '#fff' } });
  body.append(el('div', { class: 'spread' }, blank(), holder(0, k)), el('span', { class: 'spread-label', text: 'Strona 1' }));
  for (let i = 1; i < n; i += 2) {
    body.append(el('div', { class: 'spread' }, holder(i, k), i + 1 < n ? holder(i + 1, k) : blank()),
      el('span', { class: 'spread-label', text: i + 1 < n ? `Strony ${i + 1}–${i + 2}` : `Strona ${i + 1}` }));
  }
  document.body.append(wrap);
  closeBtn.focus();
}

// ── PDF do druku ─────────────────────────────────────────────────────────────
async function cropForPrint(e, cache) {
  const pl = placement(e);
  if (!cache.has(e.photo)) cache.set(e.photo, await createImageBitmap((await db.get(e.photo)).full, { imageOrientation: 'from-image' }));
  const bmp = cache.get(e.photo);
  const f = bmp.width / pl.meta.w;
  const sx = (-pl.left / pl.s) * f, sy = (-pl.top / pl.s) * f, sw = (e.w / pl.s) * f, sh = (e.h / pl.s) * f;
  const outW = Math.max(1, Math.round(Math.min(sw, (e.w / 25.4) * PRINT_DPI)));
  const outH = Math.max(1, Math.round(outW * e.h / e.w));
  const c = document.createElement('canvas');
  c.width = outW; c.height = outH;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, outW, outH);
  // toBlob zamiast toDataURL – nie blokuje strony przy setkach zdjęć
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
  c.width = c.height = 0;
  return toDataUrl(blob);
}

async function mediaDataUrl(kind, name) {
  const src = mediaSrc(kind, name);
  if (src.startsWith('data:')) return src;
  return toDataUrl(await (await fetch(src)).blob());
}

async function embeddedFontCss() {
  const out = [];
  const used = new Set([fontOf(spineOf().font).family]);
  [state.cover, ...state.pages].forEach((p) => p.elements.forEach((e) => { if (e.type === 'text' || e.type === 'title') { used.add(fontOf(e.font || (e.type === 'title' ? 'display' : 'sans')).family); if (e.bold) used.add('DM Sans'); } }));
  for (const [family, weight, file, range] of FONT_FILES) {
    if (!used.has(family)) continue;
    const data = await toDataUrl(await (await fetch(`${API_BASE}/store/fonts/${file}`)).blob());
    out.push(`@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(${data}) format('woff2');unicode-range:${range};}`);
  }
  return out.join('\n');
}

const PRINT_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pg { position: relative; overflow: hidden; break-after: page; page-break-after: always; }
.pg:last-child { break-after: auto; page-break-after: auto; }
.cover-page { page: cover; }
.pattern { position: absolute; inset: 0; background-repeat: repeat; }
.el { position: absolute; transform-origin: center; }
.el-photo { overflow: hidden; }
.el-photo img { position: absolute; display: block; }
.el-sticker img { width: 100%; height: 100%; object-fit: contain; display: block; }
.el .txt { white-space: pre-wrap; overflow-wrap: anywhere; overflow: hidden; height: 100%; }
.frame { position: absolute; inset: 0; }
.spine-text { position: absolute; white-space: nowrap; display: flex; align-items: center; padding: 0 4mm; }
.back-logo { position: absolute; }`;

let lastPrintAssets = null;   // zdjęcia z ostatniego składania albumu (do miniatury okładki w koszyku)
async function buildPrintHtml(progress) {
  const printImgs = new Map();
  const printMedia = new Map();
  const cache = new Map();
  const all = [state.cover, ...state.pages];
  const photos = all.flatMap((p) => p.elements.filter((e) => e.type === 'photo' && e.photo && photoMeta(e.photo)));
  // Kilka zdjęć naraz; każde duże zdjęcie zwalniamy z pamięci zaraz po ostatnim użyciu
  // (wcześniej trzymaliśmy wszystkie naraz – przy setkach zdjęć to zapychało pamięć i strasznie zwalniało)
  const left = new Map();
  photos.forEach((e) => left.set(e.photo, (left.get(e.photo) || 0) + 1));
  const order = [...photos].sort((a, b) => (a.photo < b.photo ? -1 : a.photo > b.photo ? 1 : 0));
  const loading = new Map();
  const getBmp = (id) => {
    if (!loading.has(id)) loading.set(id, db.get(id).then((r) => createImageBitmap(r.full, { imageOrientation: 'from-image' })).then((b) => { cache.set(id, b); return b; }));
    return loading.get(id);
  };
  let done = 0, next = 0;
  const workers = /iPhone|iPad|Android/i.test(navigator.userAgent) ? 2 : 3;
  await Promise.all(Array.from({ length: Math.min(workers, order.length) }, async () => {
    while (next < order.length) {
      const e = order[next++];
      await getBmp(e.photo);
      printImgs.set(e.id, await cropForPrint(e, cache));
      const n = left.get(e.photo) - 1; left.set(e.photo, n);
      if (!n) { cache.get(e.photo)?.close?.(); cache.delete(e.photo); loading.delete(e.photo); }
      progress(`Przygotowuję zdjęcia: ${++done} z ${photos.length}`);
    }
  }));
  cache.forEach((b) => b.close?.());
  for (const p of all) for (const e of p.elements) {
    if (e.type === 'sticker') { const lib = e.lib === 'okladki' ? 'okladki' : 'naklejki'; if (!printMedia.has(lib + '/' + e.src)) printMedia.set(lib + '/' + e.src, await mediaDataUrl(lib, e.src)); }
    if (e.type === 'photo' && e.graphic && !printMedia.has('okladki/' + e.graphic)) printMedia.set('okladki/' + e.graphic, await mediaDataUrl('okladki', e.graphic));
  }
  if (state.cover.pattern) printMedia.set('wzory/' + state.cover.pattern, await mediaDataUrl('wzory', state.cover.pattern));
  try { printMedia.set('logo', await toDataUrl(await (await fetch(LOGO_SRC)).blob())); } catch { /* bez logo z tyłu */ }
  if (state.cover.template) printMedia.set('template', await toDataUrl(await (await fetch(state.cover.template.url)).blob()));

  const opts = { mode: 'print', printImgs, printMedia };
  lastPrintAssets = { printImgs, printMedia };
  const W = coverW(state.pages.length);
  const parts = [];
  const cover = buildPage('cover', opts);
  cover.classList.add('cover-page');
  // Dla serwera: gdzie zaczyna się przód okładki (z tego robi miniaturę do koszyka)
  const g = coverGeom(state.pages.length);
  cover.dataset.frontX = String(g.frontX); cover.dataset.coverW = String(g.W); cover.dataset.wrap = String(COVER_WRAP); cover.dataset.coverH = String(COVER_H);
  parts.push(cover.outerHTML);
  const blank = `<div class="pg" style="width:${PAGE_W}mm;height:${PAGE_H}mm;background:#fff"></div>`;
  for (let i = 0; i < ENDPAPER_PAGES; i++) parts.push(blank);
  state.pages.forEach((_, i) => parts.push(buildPage(i, opts).outerHTML));
  for (let i = 0; i < ENDPAPER_PAGES; i++) parts.push(blank);
  const css = `
@page { size: ${PAGE_W}mm ${PAGE_H}mm; margin: 0; }
@page cover { size: ${W}mm ${COVER_H}mm; margin: 0; }
` + PRINT_CSS;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${await embeddedFontCss()}${css}</style></head><body>${parts.join('\n')}</body></html>`;
}

async function generatePdf() {
  const msg = el('p', { text: 'Przygotowuję album…', 'aria-live': 'polite' });
  const closeModal = modal((box) => { box.setAttribute('aria-label', 'Tworzenie PDF'); box.append(el('h2', { text: 'Tworzę PDF do druku' }), msg); });
  try {
    const html = await buildPrintHtml((t) => { msg.textContent = t; });
    const mb = html.length / 1024 / 1024;
    if (mb > 195) throw new Error(`Album ma ${mb.toFixed(0)} MB, a limit serwera to 200 MB.`);
    msg.textContent = `Wysyłam do serwera (${mb.toFixed(1)} MB) i składam PDF… to może potrwać do minuty.`;
    const res = await fetch(API_BASE + '/api/generate-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.fileUrl) throw new Error([json.error || `Serwer odpowiedział błędem ${res.status}`, json.detail].filter(Boolean).join(' – '));
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'PDF gotowy');
      box.append(el('h2', { text: 'PDF gotowy' }), el('p', { text: 'Plik ma okładkę i wszystkie strony w wymiarach do druku.' }),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', text: 'Zamknij', onClick: close }),
          el('a', { class: 'btn btn-primary', href: json.fileUrl, target: '_blank', rel: 'noopener', text: 'Otwórz PDF' })));
    });
  } catch (err) {
    console.error(err);
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'Błąd');
      box.append(el('h2', { text: 'Nie udało się utworzyć PDF' }), el('p', { text: err.message }),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-primary', text: 'Zamknij', onClick: close })));
    });
  }
}

// ── Koszyk ───────────────────────────────────────────────────────────────────
// Dodanie do koszyka: składamy PDF do druku od razu, żeby zamówienie było dokładnie takie, jak projekt teraz
async function addToCart() {
  const year = yearText();
  const msg = el('p', { text: 'Przygotowuję album do druku…', 'aria-live': 'polite' });
  const closeModal = modal((box) => { box.setAttribute('aria-label', 'Dodawanie do koszyka'); box.append(el('h2', { text: 'Dodaję do koszyka' }), msg, el('p', { class: 'note', text: 'Składamy album w plik do druku – to trwa zwykle do minuty. Nie zamykaj strony.' })); });
  try {
    const html = await buildPrintHtml((t) => { msg.textContent = t; });
    const mb = html.length / 1024 / 1024;
    if (mb > 195) throw new Error(`Album ma ${mb.toFixed(0)} MB, a limit to 200 MB. Usuń kilka bardzo dużych zdjęć i spróbuj ponownie.`);
    msg.textContent = 'Składam album w plik do druku…';
    const res = await fetch(API_BASE + '/api/generate-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ html }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.fileUrl) throw new Error([json.error || `Serwer odpowiedział błędem ${res.status}`, json.detail].filter(Boolean).join(' – '));
    const pdfFile = json.fileUrl.split('/').pop();
    let cart = [];
    try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { cart = []; }
    // Miniatura okładki do koszyka (gdyby się nie udała – koszyk pokaże kolorowy prostokąt jak wcześniej)
    // Miniaturę robi serwer razem z PDF-em (thumbUrl); gdyby jej nie było – rysujemy ją tutaj
    let thumb = null;
    const thumbUrl = json.thumbUrl ? '/files/' + json.thumbUrl.split('/').pop() : null;
    if (!thumbUrl) {
      try { msg.textContent = 'Jeszcze chwila…'; thumb = await coverFrontPreview(false, { outW: 240, quality: 0.8, assets: lastPrintAssets }); } catch (e) { console.warn('Miniatura okładki:', e); }
    }
    lastPrintAssets = null;
    const item = { albumId: state.id, dest: state.dest, title: titleText().toUpperCase(), year, color: state.cover.bg, pages: state.pages.length, pdfFile, thumb, thumbUrl, readyId: state.cover.readyId || null, collection: state.cover.collection || null, addedAt: Date.now() };
    const i = cart.findIndex((x) => x.albumId === state.id);
    if (i >= 0) cart[i] = item; else cart.push(item);
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); }
    catch { cart.forEach((x) => { delete x.thumb; }); localStorage.setItem(CART_KEY, JSON.stringify(cart)); }   // brak miejsca → bez miniatur
    window.PT?.updateCartBadge?.();
    window.PTTrack?.('koszyk');
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'Dodano do koszyka');
      box.append(el('h2', { text: 'Dodano do koszyka' }),
        el('p', { text: `Album ${albumLabel()} ${year}, ${state.pages.length} stron. Jeśli coś jeszcze zmienisz w projekcie, kliknij ponownie „Dodaj do koszyka”, żeby zamówić nową wersję.` }),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', text: 'Wróć do edycji', onClick: close }),
          el('a', { class: 'btn btn-primary', href: '/koszyk', text: 'Przejdź do koszyka' })));
    });
  } catch (err) {
    console.error(err);
    closeModal();
    modal((box, close) => {
      box.setAttribute('aria-label', 'Błąd');
      box.append(el('h2', { text: 'Nie udało się dodać albumu' }), el('p', { text: err.message }),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-primary', text: 'Zamknij', onClick: close })));
    });
  }
}

// ── Nagłówek, klawiatura, start ──────────────────────────────────────────────
function updateHeader() {
  $('#albumTitle').textContent = `Album: ${albumLabel()}`;
  $('#albumInfo').textContent = `${state.pages.length} stron, twarda oprawa 21 × 28 cm`;
}

function onKeyDown(ev) {
  if (!state || $('#modalRoot').children.length || document.querySelector('.preview-back')) return;
  if (document.getElementById('screen-editor')?.hidden) return;
  if (ev.target.closest('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicateSelected(); return; }
  if (ev.key === 'Escape') { if (cropMode) cropMode = null; else selected = null; renderStage(); renderPanel(); return; }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && selected) { ev.preventDefault(); deleteSelected(); return; }
  if (ev.key === 'Enter' && selected && findEl(selected)?.type === 'text') { ev.preventDefault(); startTextEdit(selected); return; }
  if (selected && ev.key.startsWith('Arrow')) {
    ev.preventDefault();
    const e = findEl(selected);
    const st = ev.shiftKey ? 5 : 1;
    mutate(() => {
      if (ev.key === 'ArrowLeft') e.x = r1(e.x - st);
      if (ev.key === 'ArrowRight') e.x = r1(e.x + st);
      if (ev.key === 'ArrowUp') e.y = r1(e.y - st);
      if (ev.key === 'ArrowDown') e.y = r1(e.y + st);
    });
    return;
  }
  if (ev.key === 'ArrowRight') { ev.preventDefault(); goTo(current === 'cover' ? 0 : current + 1); }
  if (ev.key === 'ArrowLeft') { ev.preventDefault(); goTo(current === 0 || current === 'cover' ? 'cover' : current - 1); }
}

function boot() {
  current = 'cover'; selected = null; editingText = null; cropMode = null; photoTarget = null;
  measureAllOverflow();
  renderStrip(); renderStage(); renderPanel(); renderTray(); renderExtras();
  updateHeader(); updateUndoButtons();
  setStatus('Zapisano');
  document.fonts?.ready.then(() => { if (!state) return; measureAllOverflow(); renderStrip(); renderStage(); });
}

// Dopasowuje szerokość nazwy kraju na okładce do tekstu, żeby rok stał równo pod jej końcem
// Dopasuj pole tytułu do szerokości napisu (dla wybranej czcionki); środek pola zostaje w miejscu
function measureTitle(t, txt = titleText()) {
  const probe = el('span', { style: { position: 'fixed', left: '-9999px', top: '0', whiteSpace: 'nowrap', fontFamily: fontOf(t.font || 'display').css, fontWeight: String(fontOf(t.font || 'display').weight), fontSize: mm(t.size), textTransform: t.upper !== false ? 'uppercase' : '', lineHeight: '1.1' }, text: txt });
  document.body.append(probe);
  const w = probe.getBoundingClientRect().width / MM_PX;
  probe.remove();
  return w;
}
function fitTitleBox(t, center = false) {
  const y = state.cover.elements.find((e) => e.role === 'year');
  const g = coverGeom(state.pages.length);
  const w = measureTitle(t);
  // wrapW: napis w kilku wierszach łamie się na szerokości z projektu (np. BIRTHDAY / PARTY)
  const maxW = t.wrapW ? Math.min(g.visW - 24, t.wrapW) : g.visW - 24;
  const cx = center ? g.frontX + g.visW / 2 : t.x + t.w / 2;
  let lines = w + 2 > maxW ? Math.ceil((w + 2) / maxW) : 1;
  if (t.wrapW) {
    // łamanie po słowach jak w przeglądarce; za dużo wierszy (np. długie imię) → mniejsza czcionka
    const words = titleText().split(/\s+/).filter(Boolean);
    const wrap = () => {
      let n = 1, cur = '';
      for (const wd of words) { const tryS = cur ? `${cur} ${wd}` : wd; if (cur && measureTitle(t, tryS) + 2 > maxW) { n++; cur = wd; } else cur = tryS; }
      return n;
    };
    const most = t.maxLines || 2;
    lines = wrap();
    while ((lines > most || words.some((wd) => measureTitle(t, wd) + 2 > maxW)) && t.size > 8) { t.size = r1(t.size * 0.93); lines = wrap(); }
    t.w = r1(Math.min(maxW, measureTitle(t) + 2));
  } else t.w = r1(Math.min(maxW, w + 2));
  t.x = r1(cx - t.w / 2);
  const oldBottom = t.y + t.h;
  t.h = r1(t.size * 1.25 * lines);
  if (y) { y.x = t.x; y.w = t.w; if (y.y >= t.y) y.y = r1(t.y + t.h + 1); }   // rok nad nazwą zostaje tam, gdzie był
  const cl = state.cover.elements.find((e) => e.role === 'country');
  // podpis z krajem idzie za nazwą: gdy nazwa się zmniejszy (np. dłuższa po polsku), podpis podjeżdża bliżej
  if (cl) {
    cl.x = t.x; cl.w = t.w;
    if (cl.y > t.y) cl.y = r1(cl.y + (t.y + t.h - oldBottom));
    // długa nazwa kraju (np. Zjednoczone Emiraty Arabskie) – mniejsza, żeby zmieściła się w jednym wierszu
    cl.baseSize = cl.baseSize || cl.size;
    cl.size = cl.baseSize;
    const cw = measureTitle({ font: cl.font || 'display', size: cl.size, upper: cl.upper }, coverName());
    if (cw + 2 > cl.w) cl.size = Math.floor(cl.size * (cl.w - 2) / cw * 10) / 10;
  }
}
function fitCoverTitle() {
  const t = state.cover.elements.find((e) => e.type === 'title');
  if (t) fitTitleBox(t, true);
}
const loadFont = (k) => (document.fonts?.load ? document.fonts.load(`${fontOf(k).weight} 20px ${fontOf(k).css}`).catch(() => {}) : Promise.resolve());

// Wybór czcionki – każda nazwa pokazana swoją czcionką
function fontPicker(value, onPick) {
  const box = el('div', { class: 'font-pick', role: 'group', 'aria-label': 'Czcionka' });
  Object.entries(FONTS).forEach(([k, f]) => box.append(el('button', {
    type: 'button', 'aria-pressed': String((value || 'sans') === k), style: { fontFamily: f.css, fontWeight: String(f.weight) }, text: f.name,
    onClick: () => loadFont(k).then(() => onPick(k)),
  })));
  return box;
}

// ── Magiczny album i uzupełnianie zdjęciami ──────────────────────────────────
const MAGIC_LAYOUTS = ['one', 'full', 'circle', 'arch', 'twoV', 'twoH', 'threeTop', 'threeL', 'four', 'mosaic', 'six'];
const layoutById = (id) => LAYOUTS.find((L) => L.id === id);
const slotsOf = (id) => layoutById(id).els().filter((e) => e.type === 'photo').length;
const pickRandom = (a) => a[Math.floor(Math.random() * a.length)];
const isEmptyFrame = (e) => e.type === 'photo' && !e.photo && !e.graphic && !e.useGraphic;
function usedPhotoIds() {
  const used = new Set();
  [state.cover, ...state.pages].forEach((p) => p.elements.forEach((e) => { if (e.type === 'photo' && e.photo) used.add(e.photo); }));
  return used;
}
function albumHasContent() {
  const filled = (e) => (e.type === 'photo' ? !!(e.photo || e.graphic) : e.type === 'text' ? !!(e.text || '').trim() : true);
  return state.pages.some((p) => p.elements.some(filled)) || state.cover.elements.some((e) => e.type === 'photo' && (e.photo || e.graphic));
}
// Cały album z losowymi układami (bez tekstów): zdjęcie na okładkę, reszta po stronach
function buildMagicAlbum(ids) {
  const queue = [...ids];
  const coverFrame = state.cover.elements.find((e) => e.type === 'photo');
  if (coverFrame && queue.length) Object.assign(coverFrame, { photo: queue.shift(), graphic: null, useGraphic: false, zoom: 1, ox: 0, oy: 0 });
  const counts = [...new Set(MAGIC_LAYOUTS.map(slotsOf))].sort((a, b) => a - b); // 1, 2, 3, 4, 6
  let prev = null;
  state.pages = state.pages.map((old, i) => {
    const left = state.pages.length - i;
    if (!queue.length) return { ...startPage(i), id: old.id, bg: old.bg };
    let want = clamp(Math.round(queue.length / left), 1, 6);
    // najbliższa dostępna liczba ramek, nie większa niż liczba zdjęć; czasem odmiana dla urozmaicenia
    if (Math.random() < 0.3) want = clamp(want + pickRandom([-1, 1]), 1, 6);
    const n = counts.filter((c) => c <= Math.min(want, queue.length)).pop() || 1;
    const options = MAGIC_LAYOUTS.filter((id) => slotsOf(id) === n && id !== prev);
    const id = pickRandom(options.length ? options : MAGIC_LAYOUTS.filter((x) => slotsOf(x) === n));
    prev = id;
    const page = { ...newPage(id), id: old.id, bg: old.bg };
    page.elements = page.elements.filter((e) => e.type !== 'text');
    page.elements.forEach((e) => { if (e.type === 'photo') e.photo = queue.shift() || null; });
    return page;
  });
  return queue.length;
}
// Wstaw niewykorzystane zdjęcia w puste ramki (okładka i strony, po kolei)
function fillEmptyFrames() {
  const used = usedPhotoIds();
  const free = state.photos.map((p) => p.id).filter((id) => !used.has(id));
  const frames = [state.cover, ...state.pages].flatMap((p) => p.elements.filter(isEmptyFrame));
  let placed = 0;
  mutate(() => { frames.forEach((e) => { if (free[placed]) { e.photo = free[placed]; placed++; } }); }, { full: true });
  return { placed, framesLeft: frames.length - placed, photosLeft: free.length - placed, frames: frames.length };
}
function pickFiles() {
  return new Promise((resolve) => {
    const inp = el('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif', class: 'sr-only' });
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { resolve([]); inp.remove(); });
    document.body.append(inp);
    inp.click();
  });
}
async function runFill() {
  const used = usedPhotoIds();
  const hasFree = state.photos.some((p) => !used.has(p.id));
  const frames = [state.cover, ...state.pages].flatMap((p) => p.elements.filter(isEmptyFrame)).length;
  if (!frames) { toast('Nie ma pustych ramek. Najpierw wybierz układy stron albo użyj magicznego albumu.'); return; }
  if (!hasFree) {
    toast('Wybierz zdjęcia, które mamy wstawić w puste ramki.');
    const files = await pickFiles();
    if (!files.length) return;
    await uploadFiles(files);
  }
  const r = fillEmptyFrames();
  renderStrip(); renderStage(); renderPanel(); renderTray();
  toast(r.framesLeft ? `Wstawiono ${r.placed} zdj. Zostało ${r.framesLeft} pustych ramek – dodaj więcej zdjęć.` : `Wstawiono ${r.placed} zdj. Wszystkie ramki są wypełnione${r.photosLeft ? ` (zostało ${r.photosLeft} niewykorzystanych zdjęć)` : ''}.`);
}
function openMagic({ welcome = false } = {}) {
  modal((box, close) => {
    box.setAttribute('aria-label', 'Magiczny album');
    box.classList.add('magic');
    const progress = el('p', { class: 'note', 'aria-live': 'polite' });
    const run = async (useExisting) => {
      let files = [];
      if (!useExisting) { files = await pickFiles(); if (!files.length) return; }
      box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const added = files.length ? await uploadFiles(files, (i, n) => { progress.textContent = `Wczytuję zdjęcia: ${i} z ${n}…`; }) : [];
      const ids = useExisting ? state.photos.map((p) => p.id) : added.map((p) => p.id);
      if (!ids.length) { progress.textContent = 'Nie udało się wczytać zdjęć.'; box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); return; }
      progress.textContent = 'Układam album…';
      let left = 0;
      mutate(() => { left = buildMagicAlbum(ids); }, { full: true });
      close();
      current = 'cover'; selected = null;
      renderStrip(); renderStage(); renderPanel(); renderTray();
      const emptyPages = state.pages.filter((p) => !p.elements.length).length;
      toast(left ? `Gotowe! ${left} zdjęć się nie zmieściło – zostały w zakładce Zdjęcia.` : emptyPages ? `Gotowe! ${emptyPages} stron zostało pustych – dodaj zdjęcia i kliknij „Uzupełnij puste ramki” albo wybierz tam układy.` : 'Gotowe! Album jest ułożony – teraz możesz wszystko dowolnie zmieniać.');
    };
    box.append(...[
      el('div', { class: 'magic-icon', 'aria-hidden': 'true', text: '✨' }),
      el('h2', { text: welcome ? 'Jak chcesz zacząć?' : 'Magiczny album' }),
      el('p', { text: `Zaznacz zdjęcia z wyjazdu, a ułożymy z nich cały album: zdjęcie na okładce i ${state.pages.length} stron z różnymi układami. Bez tekstów – dopiszesz je potem, jeśli zechcesz.` }),
      albumHasContent() ? el('p', { class: 'note warn', text: 'Uwaga: magiczny album ułoży strony od nowa. Obecny układ stron zostanie zastąpiony (możesz to cofnąć).' }) : null,
      progress,
      el('div', { class: 'actions' },
        el('button', { type: 'button', class: 'btn', text: welcome ? 'Ułożę sam' : 'Anuluj', onClick: close }),
        state.photos.length ? el('button', { type: 'button', class: 'btn', text: `Użyj wgranych zdjęć (${state.photos.length})`, onClick: () => run(true) }) : null,
        el('button', { type: 'button', class: 'btn btn-primary', text: 'Wybierz zdjęcia', onClick: () => run(false) }))].filter(Boolean));
  });
}

async function applyReadyCover(id) {
  if (!id || window.PT_OFFLINE_PDF) return;
  try {
    const list = await (await fetch(`${API_BASE}/api/gotowe-okladki?kraj=${state.dest}`)).json();
    const t = list.find((x) => x.id === id);
    if (!t) return;
    if (t.design) {
      const d = JSON.parse(JSON.stringify(t.design));
      const g = coverGeom(state.pages.length);
      const dx = t.geom ? (g.back + g.sp) - (t.geom.back + t.geom.sp) : 0;
      const mid = t.geom ? t.geom.back + t.geom.sp / 2 : g.back + g.sp / 2;
      d.elements.forEach((e) => { e.id = uid(); if (e.x + e.w / 2 >= mid) e.x = r1(e.x + dx); if (e.type === 'photo') e.photo = null; });
      delete d.template;
      state.cover = { ...d, readyId: t.id, ...(t.collection ? { collection: t.collection } : {}) };
      if (t.place) state.place = { en: t.place.en, pl: t.place.pl || t.place.en };
      const tt = state.cover.elements.find((e) => e.type === 'title');
      // Rok jest na każdej okładce: pod nazwą kraju, trochę mniejszy, w jej kolorze (można go potem zmienić albo usunąć)
      if (tt && !state.cover.elements.some((e) => e.role === 'year')) {
        // Rok tuż NAD nazwą kraju, wyśrodkowany, czcionka Szeryfowa, ok. połowy wielkości nazwy.
        // Nazwa kraju zostaje na swoim miejscu; gdy nad nią mało miejsca, rok jest mniejszy.
        // (Anton: górna krawędź liter ≈ 0,11 rozmiaru od góry pola; DM Serif: linia bazowa ≈ 0,90, wysokość cyfr ≈ 0,68.)
        const T = tt.size, minTop = COVER_WRAP + 6;
        // Rok ma na każdej okładce ten sam rozmiar; gdy nad nazwą za mało miejsca, mniejszy (ale nigdy nie wchodzi na zawinięcie)
        const ys = r1(Math.max(10, Math.min(YEAR_SIZE, (tt.y + 0.01 * T - minTop) / 0.68)));
        state.cover.elements.push(makeEl({ type: 'text', role: 'year', text: String(new Date().getFullYear()), x: tt.x, y: r1(tt.y + 0.01 * T - 0.9 * ys), w: tt.w, h: r1(ys * 1.15), size: ys, font: 'dmserif', align: 'center', color: tt.color }));
      }
      if (tt) {
        // Nazwa kraju po polsku może być dłuższa niż w projekcie – zmniejsz czcionkę, żeby zmieściła się w szerokości z projektu
        await loadFont(tt.font || 'display');
        const target = Math.min(tt.w, g.visW - 24), wNow = measureTitle(tt);
        if (wNow + 3 > target && !tt.multiline) tt.size = Math.floor(tt.size * (target - 3) / wNow * 10) / 10;   // nazwa dwuwierszowa (np. Bosnia and Herzegovina) zostaje
        if (tt.multiline) {
          // Nazwa w kilku wierszach: najdłuższe słowo musi zmieścić się w szerokości przodu (inaczej łamie się w środku słowa)
          const maxW = g.visW - 24, name = titleText();
          const longest = name.split(/\s+/).reduce((m, w) => (w.length > m.length ? w : m), '');
          const probe = { ...tt }; const keep = state.place; state.place = { en: longest, pl: longest };
          const wl = measureTitle(probe); if (keep) state.place = keep; else delete state.place;
          if (wl > maxW * 0.95) tt.size = r1(tt.size * (maxW * 0.95) / wl);
        }
        fitTitleBox(tt, false);
      }
      return;
    }
    const c = state.cover;
    c.template = { id: t.id, url: `${API_BASE}${t.url}`, name: t.name };
    c.bg = t.bg;
    c.elements = c.elements.filter((e) => e.type !== 'photo');
    if (t.hasTitle) c.elements.forEach((e) => { if (e.type === 'title' || e.role === 'year') e.hidden = true; });
  } catch (err) { console.error(err); }
}

async function startFresh(dest, pages, coverId, lang = wantLang) {
  if (state && saveTimer) writeNow();
  state = newAlbum(dest, pages, lang);
  undoStack = []; redoStack = [];
  try { await document.fonts?.load(`20px Anton`); } catch {}
  fitCoverTitle();
  if (coverId) await applyReadyCover(coverId);
  if (wantPlace && !state.place) {
    state.place = { en: wantPlace, pl: wantPlace };
    ensureCountryLine();
    const t = state.cover.elements.find((e) => e.type === 'title');
    if (t) { await loadFont(t.font || 'display'); const maxW = coverGeom(state.pages.length).visW - 24, w = measureTitle(t); if (w > maxW) t.size = r1(t.size * maxW / w); fitTitleBox(t, false); }
  }
  boot(); save();
  openMagic({ welcome: true });
}

let wantLang = 'en';
let wantPlace = '';
// Podpis z nazwą kraju pod nazwą miasta (gdy projekt go nie ma)
function ensureCountryLine() {
  const t = state.cover.elements.find((e) => e.type === 'title');
  if (!t || state.cover.elements.some((e) => e.role === 'country')) return;
  const size = r1(Math.max(6, t.size * 0.28));
  state.cover.elements.push(makeEl({ type: 'text', role: 'country', text: '', x: t.x, y: r1(t.y + t.h), w: t.w, h: r1(size * 1.2), size, font: t.font || 'display', align: 'right', color: t.color }));
  const y = state.cover.elements.find((e) => e.role === 'year');
  if (y && y.y >= t.y) y.y = r1(y.y + size * 1.2);     // rok pod nazwą zjeżdża pod podpis z krajem
}
function setPlace(name) {
  const v = String(name || '').trim().slice(0, 40);
  if (isOcc() && !v) { renderPanel(); return; }   // okazja zawsze ma napis
  mutate(() => {
    if (v && isOcc()) {
      state.place = { en: v, pl: v };
      const tt = state.cover.elements.find((e) => e.type === 'title');
      if (tt?.wrapW) { tt.baseSize = tt.baseSize || tt.size; tt.size = tt.baseSize; }   // po skróceniu napisu wraca pierwotna wielkość
    }
    else if (v) { state.place = { en: v, pl: v }; ensureCountryLine(); }
    else { delete state.place; state.cover.elements = state.cover.elements.filter((e) => e.role !== 'country'); }
    const t = state.cover.elements.find((e) => e.type === 'title');
    if (t) { shrinkTitleToFront(t); fitTitleBox(t, false); }
  });
  renderStage(); renderPanel();
}
// Dłuższa nazwa (np. po polsku: Warsaw → Warszawa) nie może łamać się w środku słowa – zmniejsz ją do szerokości przodu
function shrinkTitleToFront(t) {
  if (t.multiline) return;
  const maxW = coverGeom(state.pages.length).visW - 24, w = measureTitle(t);
  if (w + 3 > maxW) t.size = Math.floor(t.size * (maxW - 3) / w * 10) / 10;
}
function placeEditor() {
  if (isOcc()) {
    const inp = el('input', { class: 'field', maxlength: '40', placeholder: 'np. Zosia, 30. urodziny Kasi', value: placeName() });
    inp.addEventListener('change', () => setPlace(inp.value));
    return el('div', { style: { display: 'grid', gap: '8px' } }, el('p', { class: 'note', text: 'Wpisz własny napis, np. imię, datę albo „Girls trip 2026”. Możesz też kliknąć napis na okładce.' }), inp);
  }
  const inp = el('input', { class: 'field', maxlength: '40', placeholder: 'np. Sewilla, Kreta, Majorka', value: state.place ? placeName() : '' });
  inp.addEventListener('change', () => setPlace(inp.value));
  return el('div', { style: { display: 'grid', gap: '8px' } },
    el('p', { class: 'note', text: state.place ? 'Duży napis to miejsce, a pod nim jest nazwa kraju.' : 'Wpisz miasto albo region, a pojawi się jako duży napis, z nazwą kraju pod spodem.' }),
    inp,
    state.place ? el('button', { type: 'button', class: 'btn btn-small', text: `Bez miasta – tylko ${coverName()}`, onClick: () => setPlace('') }) : null);
}
// Zmiana języka nazwy kraju: nazwa zostaje na swoim miejscu (środek), dopasowuje się tylko szerokość
async function setLang(k) {
  await loadFont(state.cover.elements.find((e) => e.type === 'title')?.font || 'display');
  mutate(() => {
    state.lang = k;
    const t = state.cover.elements.find((e) => e.type === 'title');
    if (t) { shrinkTitleToFront(t); fitTitleBox(t, false); }
  });
  renderStage(); renderPanel();
}
// Dłuższa nazwa (np. po polsku: Warsaw → Warszawa) nie może łamać się w środku słowa – zmniejsz ją do szerokości przodu
function shrinkTitleToFront(t) {
  if (t.multiline) return;
  const maxW = coverGeom(state.pages.length).visW - 24, w = measureTitle(t);
  if (w + 3 > maxW) t.size = Math.floor(t.size * (maxW - 3) / w * 10) / 10;
}
let mediaReady = null;
async function init() {
  mediaReady = mediaReady || loadMedia();
  await mediaReady;
  checkAdmin();
  const params = new URLSearchParams(window.PT_PARAMS || location.search);
  const qDest = (params.get('kraj') || '').toUpperCase();
  const qPages = parseInt(params.get('strony') || '', 10);
  const wantDest = COUNTRIES[qDest] ? qDest : null;
  const wantPages = Number.isFinite(qPages) ? clamp(qPages - (qPages % 2), MIN_PAGES, MAX_PAGES) : null;
  const wantCover = params.get('okladka') || null;
  wantLang = params.get('jezyk') === 'pl' ? 'pl' : 'en';
  wantPlace = (params.get('miasto') || '').trim().slice(0, 40);

  migrateProjects();
  const projects = readList();
  const hasParams = !!(wantDest || wantPages || wantCover || wantPlace);
  if (!hasParams) {
    // bez wyboru okładki: otwórz ostatni projekt (przy kilku – pokaż listę)
    const last = localStorage.getItem(ACTIVE_KEY);
    const ids = [last, ...projects.map((m) => m.id)].filter(Boolean);
    let ok = false;
    for (const id of ids) { if (await openProject(id)) { ok = true; break; } }
    if (!ok) await startFresh('GR', 30, null);
    else if (projects.length > 1) projectsModal({ firstVisit: true });
  } else {
    // wybrana okładka: jeśli taki projekt już jest, zapytaj; inaczej nowy projekt (stare zostają)
    let same = null;
    for (const m of projects) {
      if ((wantDest && m.dest !== wantDest) || (wantCover && m.readyId !== wantCover) || (!wantCover && !wantDest)) continue;
      const p = await readProject(m.id);
      if (p && (!wantCover || (p.cover.readyId || p.cover.template?.id) === wantCover) && (!wantPlace || wantPlace === p.place?.en)) { same = p; break; }
    }
    const really = !!same;
    if (!really) await startFresh(wantDest || 'GR', wantPages || 30, wantCover);
    else {
      await openProject(same.id);
      modal((box, close) => {
        box.setAttribute('aria-label', 'Zapisany projekt');
        box.append(el('h2', { text: 'Masz już taki projekt' }),
          el('p', { text: `Masz zapisany album „${projName(projMeta(same))}”, ${same.pages.length} stron (zmieniony ${fmtDate(same.updatedAt)}). Kontynuować go czy zacząć nowy? Stary zostanie w „Moich projektach”.` }),
          el('div', { class: 'actions' },
            el('button', { type: 'button', class: 'btn', text: 'Zacznij nowy', onClick: () => { close(); startFresh(wantDest || same.dest, wantPages || 30, wantCover); } }),
            el('button', { type: 'button', class: 'btn btn-primary', text: 'Kontynuuj zapisany', onClick: close })));
      });
    }
  }
  if (!window.PT_PARAMS && location.search) history.replaceState(null, '', location.pathname);
}

// Stałe elementy strony
$('#undoBtn').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redo);
$('#prevBtn').addEventListener('click', () => goTo(current === 0 ? 'cover' : current - 1));
$('#nextBtn').addEventListener('click', () => goTo(current === 'cover' ? 0 : current + 1));
$('#previewBtn').addEventListener('click', openPreview);
$('#projectsBtn').addEventListener('click', () => projectsModal());
$('#pdfBtn')?.addEventListener('click', () => issuesModal(collectIssues(), 'Twórz PDF mimo to', () => (window.PT_OFFLINE_PDF ? window.PT_OFFLINE_PDF(modal, el) : generatePdf())));
$('#cartBtn').addEventListener('click', () => issuesModal(collectIssues(), 'Dodaj mimo to', addToCart));
for (const t of ['page', 'photos', 'extras']) $(`#tab-${t}`).addEventListener('click', () => showTab(t));
function syncAids() {
  $('#snapBtn').setAttribute('aria-pressed', String(aids.snap));
  $('#gridBtn').setAttribute('aria-pressed', String(aids.grid));
  try { localStorage.setItem('pt-aids', JSON.stringify(aids)); } catch { /* bez zapisu */ }
}
$('#magicBtn').addEventListener('click', () => openMagic());
$('#fillBtn').addEventListener('click', runFill);
$('#snapBtn').addEventListener('click', () => { aids.snap = !aids.snap; syncAids(); });
$('#gridBtn').addEventListener('click', () => { aids.grid = !aids.grid; syncAids(); renderStage(); });
syncAids();
$('#fileInput').addEventListener('change', async (ev) => { const files = [...ev.target.files]; ev.target.value = ''; await uploadFiles(files); });
$('#slotFileInput').addEventListener('change', async (ev) => {
  const files = [...ev.target.files]; ev.target.value = '';
  const added = await uploadFiles(files);
  if (added[0] && photoTarget) { const t = photoTarget; photoTarget = null; assignPhoto(t, added[0].id); }
});
const dz = $('#dropzone');
dz.addEventListener('dragover', (ev) => { ev.preventDefault(); dz.classList.add('over'); });
dz.addEventListener('dragleave', () => dz.classList.remove('over'));
dz.addEventListener('drop', (ev) => {
  ev.preventDefault(); dz.classList.remove('over');
  const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith('image/') || isHeicFile(f));
  if (files.length) uploadFiles(files);
});
document.addEventListener('keydown', onKeyDown);
let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && renderStage(), 150); });

window.PTEditorInit = init;
window.PTEditorRefresh = () => { if (state) { renderStrip(); renderStage(); renderTray(); } };
if (!window.PT_DEFER_INIT) init();
})();
