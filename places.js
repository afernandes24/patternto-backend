// PatternTo – położenie miasta / regionu na mapce strony głównej.
// GET /api/miejsce?kraj=GR&q=Crete → { lat, lon, kind: 'dot' | 'region', geo?: [[[lon, lat]…]…] } albo { none: true }
// Szukamy w OpenStreetMap (Nominatim). Każdy wynik zapisujemy w DATA_DIR/miejsca-cache.json, więc to samo miejsce
// pytamy tylko raz; zapytania idą pojedynczo (max 1 na sekundę – zasady Nominatim).
import express from 'express';
import fs from 'fs';
import path from 'path';

const BASE = (process.env.GEOCODER_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
const UA = 'PatternTo/1.0 (https://patternto.pl; kontakt@patternto.pl)';
const DOT_TYPES = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'suburb', 'quarter', 'neighbourhood', 'city_district', 'borough', 'locality', 'isolated_dwelling']);
const MAX_ENTRIES = 5000, MAX_POINTS = 2500, NONE_TTL = 7 * 864e5;
const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const r3 = (v) => Math.round(v * 1000) / 1000;

// Uproszczenie obrysu regionu: 3 miejsca po przecinku i co n-ty punkt, żeby odpowiedź była mała
function shrink(geo) {
  const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : null;
  if (!polys) return null;
  const total = polys.reduce((s, p) => s + p.reduce((t, r) => t + r.length, 0), 0);
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const out = polys.map((p) => p.map((ring) => {
    const r = ring.filter((_, i) => i % step === 0 || i === ring.length - 1).map(([x, y]) => [r3(x), r3(y)]);
    return r.length >= 4 ? r : null;
  }).filter(Boolean)).filter((p) => p.length);
  return out.length ? out : null;
}

export function placesApi({ dataDir, storeDir }) {
  const router = express.Router();
  const file = path.join(dataDir, 'miejsca-cache.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* pierwszy start */ }
  let saveTimer = null;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const keys = Object.keys(cache);
      if (keys.length > MAX_ENTRIES) keys.sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0)).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete cache[k]);
      fs.promises.writeFile(file, JSON.stringify(cache)).catch((e) => console.warn('[miejsca] zapis cache:', e.message));
    }, 2000);
  };
  let codes = {};
  try { codes = JSON.parse(fs.readFileSync(path.join(storeDir, 'kraje.json'), 'utf8')); } catch { /* brak listy krajów */ }

  // Kolejka: jedno zapytanie naraz, min. 1,1 s odstępu
  let chain = Promise.resolve(), last = 0;
  const queued = (fn) => (chain = chain.then(async () => {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try { return await fn(); } finally { last = Date.now(); }
  }));
  const pending = new Map();
  // Limit nowych (niezapisanych) wyszukiwań na osobę: 40 na godzinę
  const hits = new Map();
  const allowed = (ip) => {
    const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
    if (list.length >= 40) return false;
    list.push(now); hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    return true;
  };

  async function lookup(cc, q) {
    const url = `${BASE}/search?${new URLSearchParams({ q, countrycodes: cc.toLowerCase(), format: 'jsonv2', limit: '1', polygon_geojson: '1', polygon_threshold: '0.005', 'accept-language': 'pl,en' })}`;
    const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://patternto.pl/' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Nominatim ${r.status}`);
    const [hit] = await r.json();
    if (!hit) return { none: true };
    const lat = r3(+hit.lat), lon = r3(+hit.lon);
    const type = hit.addresstype || hit.type;
    const geo = !DOT_TYPES.has(type) && hit.geojson ? shrink(hit.geojson) : null;
    return geo ? { lat, lon, kind: 'region', geo } : { lat, lon, kind: 'dot' };
  }

  router.get('/api/miejsce', async (req, res) => {
    const cc = String(req.query.kraj || '').toUpperCase();
    const q = String(req.query.q || '').trim().slice(0, 40);
    if (!codes[cc] || q.length < 2) return res.status(400).json({ error: 'Podaj kraj i nazwę miejsca' });
    const key = `${cc}|${norm(q)}`;
    const hit = cache[key];
    if (hit && !(hit.v.none && Date.now() - hit.t > NONE_TTL)) {
      res.set('Cache-Control', 'public, max-age=86400');
      return res.json(hit.v);
    }
    if (!pending.has(key)) {
      if (!allowed(req.ip)) return res.status(429).json({ error: 'Za dużo wyszukiwań, spróbuj za chwilę' });
      pending.set(key, queued(() => lookup(cc, q)).then((v) => { cache[key] = { v, t: Date.now() }; save(); return v; }).finally(() => pending.delete(key)));
    }
    try {
      const v = await pending.get(key);
      res.set('Cache-Control', 'public, max-age=86400');
      res.json(v);
    } catch (e) {
      console.warn('[miejsca]', cc, q, e.message);
      res.status(502).json({ error: 'Nie udało się znaleźć miejsca' });
    }
  });
  return router;
}
