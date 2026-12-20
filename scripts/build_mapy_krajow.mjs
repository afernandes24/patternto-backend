// Mapki pojedynczych krajów (strona główna: wybrane miasto/region albo kraj, którego nie widać na mapie kontynentu).
// Uruchom: NODE_PATH=/tmp/geo/node_modules node scripts/build_mapy_krajow.mjs
// (paczki tylko do budowania: npm i world-atlas@2 i18n-iso-countries d3-geo topojson-client w /tmp/geo)
// Wynik: store/mapy/<KOD>.json = { k, tx, ty, lon0, b: [x0, y0, x1, y1] głównej części, c: ścieżka kraju, bg: ścieżka sąsiadów }
//   k/tx/ty/lon0 to parametry odwzorowania Mercatora – przeglądarka liczy z nich położenie miasta:
//   x = tx + k·λ, y = ty − k·ln(tan(π/4 + φ/2)), λ = (lon − lon0) w radianach.
// Do tego store/mapy/duze.json: kraje, które na mapie kontynentu są tylko kropką, a w rzeczywistości są duże (np. Rosja).
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(path.join(process.env.NODE_PATH || '/tmp/geo/node_modules', 'x.js'));
const d3 = require('d3-geo');
const topo = require('topojson-client');
const i18n = require('i18n-iso-countries');

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const STORE = path.join(ROOT, 'store');
const OUT = path.join(STORE, 'mapy');
fs.mkdirSync(OUT, { recursive: true });
const all = JSON.parse(fs.readFileSync(path.join(STORE, 'kraje.json')));

const W = 700, H = 600, PAD = 56;
const toA2 = (id) => (id === '-99' ? null : i18n.numericToAlpha2(id));
const load = (f) => JSON.parse(fs.readFileSync(require.resolve(`world-atlas/${f}`)));
const feats = (t) => topo.feature(t, t.objects.countries).features.map((f) => ({ ...f, a2: toA2(f.id) || ({ Kosovo: 'XK', 'N. Cyprus': 'CY', Somaliland: 'SO' }[f.properties.name]) }));
const F50 = feats(load('countries-50m.json'));
const F110 = feats(load('countries-110m.json'));
const R = 6371;
const r1 = (v) => Math.round(v * 10) / 10;

// Części kraju, które mają być w kadrze: największa wyspa/ląd + to, co leży blisko niej
// (Kreta tak, Gujana Francuska czy Wyspy Kanaryjskie już nie – miasto spoza kadru i tak poszerzy widok w przeglądarce)
function mainPart(f) {
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const P = polys.map((c) => { const g = { type: 'Polygon', coordinates: c }; return { c, area: d3.geoArea(g), b: d3.geoBounds(g) }; });
  P.sort((a, b) => b.area - a.area);
  const big = P[0].b;
  const spanX = ((big[1][0] - big[0][0]) + 360) % 360 || 0.5, spanY = big[1][1] - big[0][1];
  const mx = Math.max(spanX * 0.6, 2.5), my = Math.max(spanY * 0.6, 2.5);
  const cx = big[0][0] + spanX / 2;
  const near = (p) => {
    const px = (p.b[0][0] + (((p.b[1][0] - p.b[0][0]) + 360) % 360) / 2);
    const py = (p.b[0][1] + p.b[1][1]) / 2;
    const dx = Math.abs(((px - cx + 540) % 360) - 180);
    return dx <= spanX / 2 + mx && py >= big[0][1] - my && py <= big[1][1] + my;
  };
  return { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: P.filter((p, i) => i === 0 || near(p)).map((p) => p.c) } };
}

const made = [];
for (const code of Object.keys(all)) {
  const f = F50.find((x) => x.a2 === code) || F110.find((x) => x.a2 === code);
  if (!f) continue;
  const part = mainPart(f);
  const b = d3.geoBounds(part);
  const lon0 = b[0][0] + (((b[1][0] - b[0][0]) + 360) % 360) / 2;
  const proj = d3.geoMercator().rotate([-lon0, 0]);
  proj.fitExtent([[PAD, PAD], [W - PAD, H - PAD]], part);
  // Bardzo małe kraje (Monako, Malta…): nie przybliżamy bardziej niż ~3° szerokości, żeby było widać okolicę
  const kMax = (W - 2 * PAD) / (3 * Math.PI / 180);
  if (proj.scale() > kMax) {
    const c = proj.invert([W / 2, H / 2]);
    proj.scale(kMax).translate([W / 2, H / 2]);
    const p = proj(c); proj.translate([W / 2 + (W / 2 - p[0]), H / 2 + (H / 2 - p[1])]);
  }
  proj.clipExtent([[-W / 2, -H / 2], [1.5 * W, 1.5 * H]]);
  const gp = d3.geoPath(proj).digits(1);
  // Sąsiedzi: duże kraje z dokładności 110m (mniejszy plik), małe (wyspy) z 50m; tło bez miejsc po przecinku
  const gp0 = d3.geoPath(proj).digits(0);
  const bg = [];
  for (const g of F50) {
    if (g.a2 === code) continue;
    const big = d3.geoArea(g) * R * R > 60000;
    const src = big ? (F110.find((x) => x.a2 && x.a2 === g.a2 && x.properties.name === g.properties.name) || g) : g;
    const [[x0, y0], [x1, y1]] = gp0.bounds(src);
    if (!(x1 > -W / 2 && y1 > -H / 2 && x0 < 1.5 * W && y0 < 1.5 * H)) continue;
    const d = gp0(src); if (d) bg.push(d);
  }
  // Sam kraj: duże kraje z 110m (i tak są w całości w kadrze), reszta z 50m
  const own = d3.geoArea(f) * R * R > 800000 ? (F110.find((x) => x.a2 === code) || f) : f;
  const k = proj.scale(), [tx, ty] = proj.translate();
  const mb = d3.geoPath(proj).bounds(part).flat().map(Math.round);   // kadr głównej części kraju (do ustawienia widoku)
  fs.writeFileSync(path.join(OUT, `${code}.json`), JSON.stringify({ k: Math.round(k * 100) / 100, tx: r1(tx), ty: r1(ty), lon0: Math.round(lon0 * 1000) / 1000, b: mb, c: gp(own), bg: bg.join('') }));
  made.push(code);
}

// Kraje-kropki na mapach kontynentów, które naprawdę są duże → pokazujemy od razu mapę kraju
const duze = [];
for (const file of ['europe.json', 'mapa-af.json', 'mapa-as.json', 'mapa-na.json', 'mapa-sa.json', 'mapa-oc.json']) {
  const m = JSON.parse(fs.readFileSync(path.join(STORE, file)));
  for (const code of Object.keys(m.points || {})) {
    const f = F50.find((x) => x.a2 === code);
    if (f && d3.geoArea(f) * R * R > 15000 && made.includes(code)) duze.push(code);
  }
}
fs.writeFileSync(path.join(OUT, 'duze.json'), JSON.stringify(duze));
const size = made.reduce((s, c) => s + fs.statSync(path.join(OUT, `${c}.json`)).size, 0);
console.log('mapy:', made.length, 'KB razem:', Math.round(size / 1024), 'duże kropki:', duze.join(','), 'brak:', Object.keys(all).filter((c) => !made.includes(c)).join(','));
