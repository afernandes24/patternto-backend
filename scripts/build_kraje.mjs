// Buduje bazę krajów świata (store/kraje.json + store/kraje.js) i mapki kontynentów (store/mapa-<kontynent>.json).
// Uruchom: NODE_PATH=/tmp/geo/node_modules node scripts/build_kraje.mjs
// (paczki tylko do budowania: npm i world-atlas@2 i18n-iso-countries countries-list d3-geo topojson-client w /tmp/geo)
//
// kraje.json: { "GR": ["Grecja", "Greece", "eu", ["aliasy do szukania"]], ... }
// Kolejność: najpierw dotychczasowe kraje europejskie (tak samo jak wcześniej – od niej zależą domyślne kolory
// okładek), potem reszta świata alfabetycznie po polsku.
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(path.join(process.env.NODE_PATH || '/tmp/geo/node_modules', 'x.js'));
const i18n = require('i18n-iso-countries');
const { countries: CL } = require('countries-list');
const d3 = require('d3-geo');
const topo = require('topojson-client');

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const STORE = path.join(ROOT, 'store');

// Dotychczasowe kraje (Europa) – nazwy bez zmian
const OLD_PL = { AL: 'Albania', AT: 'Austria', BA: 'Bośnia i Hercegowina', BE: 'Belgia', BG: 'Bułgaria', CH: 'Szwajcaria', CY: 'Cypr', CZ: 'Czechy', DE: 'Niemcy', DK: 'Dania', EE: 'Estonia', ES: 'Hiszpania', FI: 'Finlandia', FR: 'Francja', GB: 'Wielka Brytania', GR: 'Grecja', HR: 'Chorwacja', HU: 'Węgry', IE: 'Irlandia', IS: 'Islandia', IT: 'Włochy', LT: 'Litwa', LU: 'Luksemburg', LV: 'Łotwa', MD: 'Mołdawia', ME: 'Czarnogóra', MK: 'Macedonia Północna', NL: 'Holandia', NO: 'Norwegia', PL: 'Polska', PT: 'Portugalia', RO: 'Rumunia', RS: 'Serbia', SE: 'Szwecja', SI: 'Słowenia', SK: 'Słowacja', TR: 'Turcja', UA: 'Ukraina', XK: 'Kosowo', GE: 'Gruzja', AD: 'Andora', BY: 'Białoruś', LI: 'Liechtenstein', MC: 'Monako', MT: 'Malta', RU: 'Rosja', SM: 'San Marino', VA: 'Watykan' };
const OLD_EN = { AL: 'Albania', AT: 'Austria', BA: 'Bosnia and Herzegovina', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland', CY: 'Cyprus', CZ: 'Czech Republic', DE: 'Germany', DK: 'Denmark', EE: 'Estonia', ES: 'Spain', FI: 'Finland', FR: 'France', GB: 'United Kingdom', GR: 'Greece', HR: 'Croatia', HU: 'Hungary', IE: 'Ireland', IS: 'Iceland', IT: 'Italy', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', MD: 'Moldova', ME: 'Montenegro', MK: 'North Macedonia', NL: 'Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania', RS: 'Serbia', SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', TR: 'Turkey', UA: 'Ukraine', XK: 'Kosovo', GE: 'Georgia', AD: 'Andorra', BY: 'Belarus', LI: 'Liechtenstein', MC: 'Monaco', MT: 'Malta', RU: 'Russia', SM: 'San Marino', VA: 'Vatican' };

// Pomijamy terytoria bez stałych mieszkańców / turystyki
const SKIP = new Set(['AC', 'TA', 'AQ', 'BV', 'HM', 'TF', 'UM', 'GS', 'IO', 'CX', 'CC', 'PN', 'SJ', 'NF', 'BQ', 'AX', 'GG', 'JE', 'IM', 'FO', 'GI', 'EH', 'TK', 'NU', 'WF', 'BL', 'MF', 'PM', 'SH', 'YT', 'MS', 'AI', 'VG', 'TC', 'KY', 'CW', 'SX', 'AW', 'GP', 'MQ', 'GF', 'RE', 'NC', 'PF', 'AS', 'GU', 'MP', 'VI', 'FK', 'BM']);
// …ale te znane miejsca podróży zostawiamy mimo to
const KEEP = new Set(['RE', 'PF', 'NC', 'GU', 'AW', 'CW', 'KY', 'BM', 'GP', 'MQ', 'VG', 'TC', 'FO', 'GI', 'FK']);

// Ładniejsze nazwy (na okładkę i do szukania)
const PL_FIX = { US: 'Stany Zjednoczone', ZA: 'RPA', CD: 'Demokratyczna Republika Konga', MM: 'Mjanma (Birma)', CZ: 'Czechy', KR: 'Korea Południowa', KP: 'Korea Północna', AE: 'Zjednoczone Emiraty Arabskie', DO: 'Dominikana', CV: 'Wyspy Zielonego Przylądka', CI: 'Wybrzeże Kości Słoniowej', TW: 'Tajwan', PF: 'Polinezja Francuska', RE: 'Reunion', GP: 'Gwadelupa', MQ: 'Martynika' };
const EN_FIX = { US: 'USA', GB: 'United Kingdom', RU: 'Russia', KR: 'South Korea', KP: 'North Korea', CD: 'DR Congo', CG: 'Congo', CI: "Côte d'Ivoire", CV: 'Cape Verde', CZ: 'Czech Republic', TW: 'Taiwan', VA: 'Vatican', LA: 'Laos', SY: 'Syria', IR: 'Iran', VN: 'Vietnam', BO: 'Bolivia', VE: 'Venezuela', TZ: 'Tanzania', MD: 'Moldova', FM: 'Micronesia', PS: 'Palestine', BN: 'Brunei', MO: 'Macau', HK: 'Hong Kong', AE: 'United Arab Emirates', DO: 'Dominican Republic', MM: 'Myanmar', SZ: 'Eswatini', ST: 'São Tomé and Príncipe', TL: 'Timor-Leste', VC: 'Saint Vincent', KN: 'Saint Kitts and Nevis', LC: 'Saint Lucia', AG: 'Antigua and Barbuda', TT: 'Trinidad and Tobago', BA: 'Bosnia and Herzegovina' };
const ALIAS = { US: ['USA', 'Ameryka', 'America', 'Stany'], GB: ['Anglia', 'England', 'UK', 'Szkocja', 'Walia'], AE: ['Dubaj', 'Dubai', 'Emiraty', 'ZEA', 'UAE'], ZA: ['Republika Południowej Afryki', 'South Africa'], NL: ['Holandia', 'Niderlandy'], CZ: ['Czechia'], MM: ['Birma', 'Burma'], CV: ['Republika Zielonego Przylądka'], DO: ['Dominican'], TH: ['Thailand'], CN: ['China'], KR: ['Korea'], MV: ['Malediwy'], LK: ['Cejlon'], ID: ['Bali'], TZ: ['Zanzibar'], EG: ['Egypt'] };
// Kontynent: Europa jak dotąd (także Turcja, Cypr, Gruzja, Rosja), reszta wg countries-list
const CONT = { EU: 'eu', AF: 'af', AS: 'as', NA: 'na', SA: 'sa', OC: 'oc' };

const all = {};
for (const code of Object.keys(OLD_PL)) all[code] = [OLD_PL[code], OLD_EN[code], 'eu', ALIAS[code] || []];
const rest = Object.keys(CL).filter((c) => !all[c] && (!SKIP.has(c) || KEEP.has(c)) && CONT[CL[c].continent]);
const plName = (c) => PL_FIX[c] || i18n.getName(c, 'pl') || CL[c].name;
rest.sort((a, b) => plName(a).localeCompare(plName(b), 'pl'));
for (const c of rest) {
  let cont = CONT[CL[c].continent];
  if (['AM', 'AZ', 'KZ'].includes(c)) cont = 'as';
  all[c] = [plName(c), EN_FIX[c] || CL[c].name, cont, ALIAS[c] || []];
}
fs.writeFileSync(path.join(STORE, 'kraje.json'), JSON.stringify(all));
fs.writeFileSync(path.join(STORE, 'kraje.js'), `/* Wygenerowane przez scripts/build_kraje.mjs – nie edytuj ręcznie. { kod: [PL, EN, kontynent, aliasy] } */\nwindow.PT_KRAJE = ${JSON.stringify(all)};\n`);
console.log('krajów:', Object.keys(all).length);

// ── Mapki kontynentów (format jak europe.json: { bg: [d…], countries: {kod: d}, points: {kod: [x, y]} }) ──
const W = 700, H = 600;
const world110 = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-110m.json')));
const world50 = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json')));
const toA2 = (id) => (id === '-99' ? null : i18n.numericToAlpha2(id));
const feats = (t) => topo.feature(t, t.objects.countries).features.map((f) => ({ ...f, a2: toA2(f.id) || ({ Kosovo: 'XK', 'N. Cyprus': 'CY', Somaliland: 'SO' }[f.properties.name]) }));
const F110 = feats(world110), F50 = feats(world50);

// Ramka mapy każdego kontynentu (kraje, do których dopasowujemy widok) i obrót projekcji
const MAPS = {
  af: { fit: ['MA', 'ZA', 'SN', 'SO', 'EG', 'MG', 'TN'], proj: () => d3.geoMercator() },
  as: { fit: ['TR', 'JP', 'ID', 'IN', 'MN', 'SA', 'PH', 'YE'], proj: () => d3.geoMercator() },
  na: { fit: ['CA', 'US', 'MX', 'PA', 'CU', 'TT'], proj: () => d3.geoConicEqualArea().parallels([20, 60]).rotate([100, 0]) },
  sa: { fit: ['CO', 'VE', 'BR', 'CL', 'AR', 'EC'], proj: () => d3.geoMercator() },
  oc: { fit: ['AU', 'NZ', 'PG', 'FJ', 'WS', 'PF', 'MH'], proj: () => d3.geoMercator().rotate([-170, 0]) },
};
const r1 = (v) => Math.round(v * 10) / 10;
// Wyspy, których nie ma osobno w danych mapy (część Francji / USA) albo z mylącym środkiem
const LONLAT = { RE: [55.5, -21.1], GP: [-61.55, 16.25], MQ: [-61.0, 14.65], GU: [144.8, 13.45], PF: [-149.4, -17.6], KI: [-157.4, 1.9], FM: [158.2, 6.9], MH: [171.2, 7.1], PW: [134.5, 7.5], TV: [179.2, -8.5], TO: [-175.2, -21.2], WS: [-172.1, -13.8], CK: [-159.8, -21.2], NR: [166.9, -0.5] };
for (const [cont, cfg] of Object.entries(MAPS)) {
  const proj = cfg.proj();
  const fitF = { type: 'FeatureCollection', features: F50.filter((f) => cfg.fit.includes(f.a2)) };
  proj.fitExtent([[24, 24], [W - 24, H - 24]], fitF);
  proj.clipExtent([[0, 0], [W, H]]);
  const gp = d3.geoPath(proj).digits(1);
  const out = { bg: [], countries: {}, points: {} };
  for (const f of F110) {
    const d = gp(f);
    if (!d) continue;
    const [[x0, y0], [x1, y1]] = gp.bounds(f);
    if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) continue;
    const mine = f.a2 && all[f.a2] && all[f.a2][2] === cont;
    if (mine && (x1 - x0) * (y1 - y0) > 40) out.countries[f.a2] = d;
    else out.bg.push(d);
  }
  // Małe kraje i wyspy (brak w 110m albo kilka pikseli) – kropka w środku kraju
  for (const [code, v] of Object.entries(all)) {
    if (v[2] !== cont || out.countries[code]) continue;
    const f = F50.find((x) => x.a2 === code) || F110.find((x) => x.a2 === code);
    const ll = LONLAT[code] || (f && d3.geoCentroid(f));
    const pt = ll ? proj(ll) : null;
    if (pt && pt[0] > 4 && pt[1] > 4 && pt[0] < W - 4 && pt[1] < H - 4) out.points[code] = [r1(pt[0]), r1(pt[1])];
  }
  // Tło: łączymy w jedną ścieżkę (mniej elementów SVG)
  out.bg = [out.bg.join('')];
  fs.writeFileSync(path.join(STORE, `mapa-${cont}.json`), JSON.stringify(out));
  const missing = Object.entries(all).filter(([c, v]) => v[2] === cont && !out.countries[c] && !out.points[c]).map(([c]) => c);
  console.log(cont, 'kraje', Object.keys(out.countries).length, 'kropki', Object.keys(out.points).length, 'KB', Math.round(fs.statSync(path.join(STORE, `mapa-${cont}.json`)).size / 1024), missing.length ? 'brak: ' + missing.join(',') : '');
}
