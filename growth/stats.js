// growth/stats.js – statystyki odwiedzin i sprzedaży (jak w Aktach): bez cookies, bez adresów IP.
// Wejścia zapisuje POST /api/stat (skrypt w common.js), panel czyta getStats() i getLive().
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db, allRows, getAdmins, isAdminOrder, hourOf, weekdayOf, PAID, COUNTRIES_PL } from './core.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXCLUDE_COOKIE = 'pt_nie_licz';

// ── Kanały pozyskania ──────────────────────────────────────────────────────
export const CHANNELS = ['Meta Ads', 'Google Ads', 'Facebook', 'Instagram', 'TikTok', 'Pinterest', 'Mail', 'Wyszukiwarka', 'Inne strony', 'Bezpośrednio', 'Nieznane'];
const MAIL_HOSTS = /(^|\.)(com\.google\.android\.gm|com\.microsoft\.office\.outlook|mail\.google\.com|poczta\.(onet|wp|interia|o2)\.pl|outlook\.(live|office)\.com|mail\.yahoo\.com|poczta\.gazeta\.pl|mail\.proton\.me|1poczta\.wp\.pl)$/;
export function hasSource(t) {
  if (!t) return false;
  if (t.ref && /(^|\.)(stripe\.com|checkout\.stripe\.com)$/.test(t.ref)) return false;
  return Boolean(t.s || t.m || t.c || t.cid || t.ref);
}
export function channelOf(t) {
  if (!t) return 'Nieznane';
  if (!hasSource(t)) return 'Bezpośrednio';
  const s = (t.s || '').toLowerCase(), m = (t.m || '').toLowerCase(), c = (t.c || '').toLowerCase(), ref = (t.ref || '').toLowerCase();
  const paid = /^(paid|cpc|ppc|cpm|ads?|paid[_-]?social|display)$/.test(m);
  const metaSrc = /^(fb|ig|msg|an|facebook|instagram|meta|messenger|audience_network|threads)$/.test(s);
  if ((paid && metaSrc) || /^meta[-_]/.test(c) || (t.cid === 'fb' && paid)) return 'Meta Ads';
  if (t.cid === 'g' || (paid && /google|youtube/.test(s))) return 'Google Ads';
  if (/^(e-?mail|newsletter)$/.test(m) || /^(mail|e-?mail|newsletter)$/.test(s) || MAIL_HOSTS.test(ref)) return 'Mail';
  if (/^(fb|facebook|messenger)$/.test(s) || /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(ref)) return 'Facebook';
  if (/^(ig|instagram)$/.test(s) || /(^|\.)instagram\.com$/.test(ref)) return 'Instagram';
  if (/tiktok/.test(s) || t.cid === 'tt' || /(^|\.)tiktok\.com$/.test(ref)) return 'TikTok';
  if (/pinterest/.test(s) || /pinterest\./.test(ref)) return 'Pinterest';
  if (/google|bing|duckduckgo|yahoo|ecosia/.test(s) || /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org)$/.test(ref)) return 'Wyszukiwarka';
  if (s || ref) return 'Inne strony';
  return 'Bezpośrednio';
}
/** Wejście przesłane z koszyka (JSON z sessionStorage) – do zapisania przy zamówieniu. */
export function parseTouch(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const str = (k, n = 80, keep = false) => (typeof raw[k] === 'string' && raw[k] ? (keep ? raw[k] : raw[k].toLowerCase()).slice(0, n) : null);
  const t = { s: str('s'), m: str('m'), c: str('c'), ct: str('ct', 120, true), ref: str('ref', 100), cid: str('cid', 4), lp: str('lp', 120) };
  return hasSource(t) ? t : null;
}

export function classifySource(utmSource, refHost) {
  if (utmSource) return utmSource;
  if (!refHost) return 'bezpośrednio';
  const h = refHost.toLowerCase();
  const map = [
    [MAIL_HOSTS, 'mail'], [/(^|\.)google\./, 'google'], [/(^|\.)bing\.com$/, 'bing'], [/duckduckgo\.com$/, 'duckduckgo'],
    [/instagram\.com$/, 'instagram'], [/(facebook\.com|fb\.com|fb\.me)$/, 'facebook'], [/tiktok\.com$/, 'tiktok'],
    [/(youtube\.com|youtu\.be)$/, 'youtube'], [/pinterest\./, 'pinterest'], [/(t\.co|twitter\.com|x\.com)$/, 'x / twitter'],
    [/reddit\.com$/, 'reddit'], [/wykop\.pl$/, 'wykop'], [/stripe\.com$/, 'powrót z płatności'],
  ];
  return map.find(([re]) => re.test(h))?.[1] ?? h;
}
export function deviceFromUA(ua) {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'telefon';
  return 'komputer';
}

// ── Lokalizacja z nagłówków Cloudflare ─────────────────────────────────────
const OLD_CODES = { '02': 'DS', '04': 'KP', '06': 'LU', '08': 'LB', 10: 'LD', 12: 'MA', 14: 'MZ', 16: 'OP', 18: 'PK', 20: 'PD', 22: 'PM', 24: 'SL', 26: 'SK', 28: 'WN', 30: 'WP', 32: 'ZP' };
const VALID = new Set(Object.values(OLD_CODES));
const BY_NAME = [[/lower silesia|dolno/i, 'DS'], [/kuyavi|kujaw/i, 'KP'], [/lublin|lubel/i, 'LU'], [/lubus/i, 'LB'], [/[lł][oó]d[zź]/i, 'LD'], [/lesser poland|ma[lł]opol/i, 'MA'], [/masovi|mazowi/i, 'MZ'], [/opol/i, 'OP'], [/subcarpath|podkarp/i, 'PK'], [/podlas|podlach/i, 'PD'], [/west pomeran|zachodniopomor/i, 'ZP'], [/pomeran|pomorsk/i, 'PM'], [/silesi|[sś]l[aą]sk/i, 'SL'], [/holy cross|[sś]wi[eę]tokrzysk/i, 'SK'], [/warmi|mazur/i, 'WN'], [/greater poland|wielkopol/i, 'WP']];
export function fixText(s) {
  if (!s) return null;
  let t = String(s);
  if (/[Â-Å]/.test(t) && [...t].every((c) => c.charCodeAt(0) <= 0xff)) {
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from([...t].map((c) => c.charCodeAt(0)))); } catch { /* nie był zepsuty */ }
  }
  if (/%[0-9a-f]{2}/i.test(t)) { try { t = decodeURIComponent(t); } catch { /* zostaw */ } }
  return t.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim() || null;
}
function plRegion(country, code, name) {
  if (country !== 'PL') return null;
  const c = String(code || '').toUpperCase().replace(/^PL-/, '');
  if (VALID.has(c)) return c;
  if (OLD_CODES[c]) return OLD_CODES[c];
  return BY_NAME.find(([re]) => re.test(name || ''))?.[1] ?? null;
}
const coord = (v, min, max) => { const n = v ? Number.parseFloat(v) : NaN; return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 1000) / 1000 : null; };
export function geoFromReq(req) {
  const raw = req.get('cf-ipcountry');
  const country = raw && /^[A-Z]{2}$/.test(raw) && raw !== 'XX' && raw !== 'T1' ? raw : null;
  return {
    country,
    region: plRegion(country, req.get('cf-region-code'), fixText(req.get('cf-region'))),
    city: fixText(req.get('cf-ipcity'))?.slice(0, 80) ?? null,
    lat: coord(req.get('cf-iplatitude'), -90, 90),
    lon: coord(req.get('cf-iplongitude'), -180, 180),
  };
}

/** Dzienny anonimowy identyfikator – adresu IP nie zapisujemy, skrót zmienia się co dzień. */
export function visitorHash(req, at = new Date()) {
  const ip = (req.get('cf-connecting-ip') || (req.get('x-forwarded-for') || '').split(',')[0] || req.socket?.remoteAddress || '').trim();
  return crypto.createHash('sha256').update(`${at.toISOString().slice(0, 10)}|${ip}|${req.get('user-agent') || ''}|${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}`).digest('hex').slice(0, 16);
}
export function excludedCountries() {
  return new Set(String(process.env.STATS_EXCLUDE_COUNTRIES ?? 'US').split(',').map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)));
}
export const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-externalagent|meta-externalfetcher|headless|lighthouse|pingdom|uptime|curl|wget|python|axios|node-fetch|go-http|java\/|okhttp|phantom|puppeteer|playwright|selenium|bytespider|petalbot|ahrefs|semrush|mj12|dotbot|adsbot|google-inspectiontool|apis-google|feedfetcher|cloudflare/i;

// ── Zapis wejścia ──────────────────────────────────────────────────────────
const hits = new Map();
function allow(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now); hits.set(key, list);
  if (hits.size > 20000) hits.clear();
  return true;
}
let tableMissing = false;
export async function recordView(req, body) {
  const a = db();
  if (!a || tableMissing) return;
  if ((req.get('cookie') || '').split(/;\s*/).includes(`${EXCLUDE_COOKIE}=1`)) return;
  const ua = req.get('user-agent') || '';
  if (!ua || BOT_UA.test(ua) || body?.w === 1) return;
  const geo = geoFromReq(req);
  if (geo.country && excludedCountries().has(geo.country)) return;
  const p = String(body?.p ?? '').slice(0, 200);
  if (!p.startsWith('/') || p.startsWith('/admin') || p.startsWith('/api')) return;
  const visitor = visitorHash(req);
  if (!allow(`stat:${visitor}`, 120, 10 * 60 * 1000)) return;
  const qs = new URLSearchParams(String(body?.q ?? '').slice(0, 1000));
  const utm = (k) => qs.get(k)?.trim().toLowerCase().slice(0, 60) || null;
  let refHost = null;
  try {
    const h = body?.r ? new URL(body.r).hostname.replace(/^www\./, '') : '';
    const own = (req.get('host') || '').replace(/^www\./, '').replace(/:\d+$/, '');
    if (h && h !== own && h !== 'patternto.pl') refHost = h.slice(0, 100);
  } catch { refHost = null; }
  const cid = qs.has('fbclid') ? 'fb' : qs.has('gclid') || qs.has('gbraid') || qs.has('wbraid') ? 'g' : qs.has('ttclid') ? 'tt' : null;
  const row = {
    path: p, visitor, source: classifySource(utm('utm_source'), refHost), referrer_host: refHost,
    utm_source: utm('utm_source'), utm_medium: utm('utm_medium'), utm_campaign: utm('utm_campaign'),
    utm_content: qs.get('utm_content')?.trim().slice(0, 120) || null, click_id: cid,
    device: deviceFromUA(ua), country: geo.country, region: geo.region, city: geo.city, lat: geo.lat, lon: geo.lon,
  };
  const { error } = await a.from('page_views').insert(row);
  if (error && /page_views|does not exist|schema cache/.test(error.message || '')) tableMissing = true;
  // Raz na jakiś czas sprzątamy dane starsze niż 13 miesięcy (tak mówi polityka prywatności)
  if (Math.random() < 0.01) await a.from('page_views').delete().lt('at', new Date(Date.now() - 400 * 864e5).toISOString());
}

// ── Mapa: powiat dla punktu (ta sama projekcja co granice na mapie) ─────────
let POWIATY = null, CITIES = null;
const loadGeo = () => {
  if (!POWIATY) POWIATY = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'store', 'admin-geo', 'powiaty.json'), 'utf8'));
  if (!CITIES) CITIES = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(HERE, 'cities.json'), 'utf8'))).map(([k, v]) => [k.toLowerCase().normalize('NFC'), v]));
};
const cityCoords = (name) => { if (!name) return null; loadGeo(); return CITIES.get(String(name).toLowerCase().normalize('NFC').trim()) ?? null; };
const K = 3338.43, LON0 = 14.1229;
const MERC = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const MERC_TOP = MERC(54.8358);
const project = (lat, lon) => ({ x: 8 + K * (((lon - LON0) * Math.PI) / 180), y: 8.3 + K * (MERC_TOP - MERC(lat)) });
let index = null;
function buildIndex() {
  loadGeo();
  index = POWIATY.map((p) => {
    const rings = p.d.split('M').filter(Boolean).map((part) => part.replace(/Z/g, '').split('L').flatMap((xy) => xy.split(',').map(Number)));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
    return { id: p.id, rings, box: [x0, y0, x1, y1], cx: p.cx, cy: p.cy };
  });
  return index;
}
function inside(x, y, rings) {
  let hit = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const powCache = new Map();
function powiatAt(lat, lon) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (powCache.has(key)) return powCache.get(key);
  const { x, y } = project(lat, lon);
  const idx = index || buildIndex();
  let found = null;
  for (const p of idx) {
    if (x < p.box[0] || x > p.box[2] || y < p.box[1] || y > p.box[3]) continue;
    if (inside(x, y, p.rings)) { found = p.id; break; }
  }
  if (found == null) { let best = 625; for (const p of idx) { const d = (p.cx - x) ** 2 + (p.cy - y) ** 2; if (d < best) { best = d; found = p.id; } } }
  if (powCache.size > 5000) powCache.clear();
  powCache.set(key, found);
  return found;
}

// ── Zestawienie do panelu ──────────────────────────────────────────────────
const top = (m, n = 10) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, value]) => ({ label, value }));
const inc = (m, k, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
const PLACEMENT = { fb: 'Facebook', ig: 'Instagram', msg: 'Messenger', an: 'Audience Network', th: 'Threads' };
const adName = (raw) => {
  if (!raw) return null;
  let v = raw;
  for (let i = 0; i < 2 && /%[0-9A-F]{2}|\+/i.test(v); i++) { try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { break; } }
  return v.trim();
};
const maskEmail = (e) => { const [u, d] = String(e).split('@'); return d ? `${u.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(5, u.length - 2)))}@${d}` : e; };
const WAW = { timeZone: 'Europe/Warsaw' };
const countryName = (c) => COUNTRIES_PL[c] || c;
const destOf = (p) => p.match(/^\/(?:okladka|edytor)\/([A-Z]{2})$/)?.[1] || null;

export async function getStats(days) {
  const a = db();
  const since = new Date(Date.now() - (days - 1) * 864e5);
  since.setHours(0, 0, 0, 0);
  const sinceIso = since.toISOString();
  const [pv, ord, admins, subs] = await Promise.all([
    allRows(() => a.from('page_views').select('at, path, visitor, source, referrer_host, utm_source, utm_medium, utm_campaign, utm_content, click_id, device, country, region, city, lat, lon').gte('at', sinceIso).order('at').order('id')),
    allRows(() => a.from('orders').select('id, number, user_id, email, status, total_grosze, paid_at, created_at, updated_at, discount_code, items, geo_country, geo_region, geo_city, geo_lat, geo_lon, src_channel, src_source, src_medium, src_campaign, src_content, visitor').gte('created_at', sinceIso).order('created_at'), 50000),
    getAdmins(),
    a.from('newsletter_subscribers').select('email, confirmed_at').gte('created_at', sinceIso).limit(50000),
  ]);
  let orders = ord;
  const sourcesReady = !ord.error;
  if (ord.error) orders = await allRows(() => a.from('orders').select('id, number, user_id, email, status, total_grosze, created_at, updated_at, discount_code, items').gte('created_at', sinceIso).order('created_at'), 50000);

  const blocked = excludedCountries();
  const allViews = (pv.data || []).map((v) => ({ ...v, city: fixText(v.city) }));
  const isStep = (p) => p.startsWith('/_e/');
  const counted = allViews.filter((v) => !v.country || !blocked.has(v.country));
  const views = counted.filter((v) => !isStep(v.path));
  const stepVisitors = (step) => new Set(counted.filter((v) => v.path === `/_e/${step}`).map((v) => v.visitor)).size;
  const botsFiltered = new Set(allViews.filter((v) => v.country && blocked.has(v.country)).map((v) => v.visitor)).size;

  const ords = (orders.data || []).filter((o) => !isAdminOrder(o, admins)).map((o) => ({ ...o, geo_city: fixText(o.geo_city), paid_at: o.paid_at || (PAID.includes(o.status) ? o.updated_at || o.created_at : null) }));
  const paid = ords.filter((o) => PAID.includes(o.status) && o.status !== 'zwrocone').sort((x, y) => String(y.paid_at).localeCompare(String(x.paid_at)));

  const firstByVisitor = new Map(), pathsByVisitor = new Map(), viewsByVisitor = new Map();
  for (const v of views) {
    if (!firstByVisitor.has(v.visitor)) firstByVisitor.set(v.visitor, v);
    if (!pathsByVisitor.has(v.visitor)) pathsByVisitor.set(v.visitor, new Set());
    pathsByVisitor.get(v.visitor).add(v.path);
    inc(viewsByVisitor, v.visitor);
  }
  const visitors = firstByVisitor.size;
  const sawCart = (vis) => pathsByVisitor.get(vis)?.has('/koszyk') ?? false;
  const touchOf = (v) => ({ s: v.utm_source, m: v.utm_medium, c: v.utm_campaign, ct: v.utm_content, ref: v.referrer_host, cid: v.click_id });
  const channelByVisitor = new Map();
  for (const [vis, v] of firstByVisitor) channelByVisitor.set(vis, channelOf(touchOf(v)));
  const orderChannel = (o) => {
    let ch = CHANNELS.includes(o.src_channel) ? o.src_channel : o.visitor && channelByVisitor.has(o.visitor) ? channelByVisitor.get(o.visitor) : 'Nieznane';
    const code = String(o.discount_code || '').toUpperCase();
    if ((ch === 'Nieznane' || ch === 'Bezpośrednio') && /^(DRUGI|TYDZIEN|DZIEKUJE)/.test(code)) ch = 'Mail';
    if (ch === 'Wyszukiwarka' && /android\.gm|outlook/.test(o.src_source || '')) ch = 'Mail';
    return ch;
  };
  const orderAd = (o) => adName(o.src_content ?? (o.visitor ? firstByVisitor.get(o.visitor)?.utm_content : null));
  const orderPlacement = (o) => { const s = o.src_source ?? (o.visitor ? firstByVisitor.get(o.visitor)?.utm_source : null); return s ? PLACEMENT[s] ?? s : null; };

  const dayKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', WAW);
  const daily = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * 864e5 + 12 * 36e5);
    if (d.getTime() - 12 * 36e5 <= Date.now()) daily.set(dayKey(d.toISOString()), { visitors: 0, revenue: 0, orders: 0 });
  }
  for (const v of firstByVisitor.values()) { const d = daily.get(dayKey(v.at)); if (d) d.visitors += 1; }
  for (const o of paid) { const d = o.paid_at ? daily.get(dayKey(o.paid_at)) : null; if (d) { d.revenue += o.total_grosze; d.orders += 1; } }

  const ch = new Map();
  const row = (c) => ch.get(c) ?? ch.set(c, { channel: c, visitors: 0, carts: 0, orders: 0, revenue: 0 }).get(c);
  for (const [vis, c] of channelByVisitor) { const r = row(c); r.visitors += 1; if (sawCart(vis)) r.carts += 1; }
  for (const o of paid) { const r = row(orderChannel(o)); r.orders += 1; r.revenue += o.total_grosze; }
  const channels = [...ch.values()].sort((x, y) => y.revenue - x.revenue || y.orders - x.orders || y.visitors - x.visitors);

  const ads = new Map(), placements = new Map();
  const ad = (label) => ads.get(label) ?? ads.set(label, { label, visitors: 0, carts: 0, orders: 0, revenue: 0 }).get(label);
  const meta = { visitors: 0, carts: 0, orders: 0, revenue: 0 };
  for (const [vis, c] of channelByVisitor) {
    if (c !== 'Meta Ads') continue;
    const v = firstByVisitor.get(vis);
    meta.visitors += 1;
    const r = ad(adName(v.utm_content) ?? 'bez nazwy reklamy');
    r.visitors += 1;
    if (sawCart(vis)) { meta.carts += 1; r.carts += 1; }
    if (v.utm_source) inc(placements, PLACEMENT[v.utm_source] ?? v.utm_source);
  }
  for (const o of paid) {
    if (orderChannel(o) !== 'Meta Ads') continue;
    meta.orders += 1; meta.revenue += o.total_grosze;
    const r = ad(orderAd(o) ?? (o.discount_code ? `kod ${o.discount_code}` : 'bez nazwy reklamy'));
    r.orders += 1; r.revenue += o.total_grosze;
  }

  const buyerChannels = new Map();
  for (const o of paid) inc(buyerChannels, orderChannel(o));
  const buyers = paid.slice(0, 40).map((o) => {
    const c = orderChannel(o);
    const detail = c === 'Meta Ads' ? [orderAd(o), orderPlacement(o)].filter(Boolean).join(' · ') || null : c === 'Inne strony' || c === 'Wyszukiwarka' ? o.src_source ?? null : o.src_campaign ?? null;
    return {
      at: o.paid_at, number: o.number, email: maskEmail(o.email), total: o.total_grosze, channel: c, detail,
      city: o.geo_city ?? (o.geo_country && o.geo_country !== 'PL' ? countryName(o.geo_country) : null),
      code: o.discount_code, albums: (o.items || []).map((i) => `${countryName(i.dest)} ${i.pages} str.`),
    };
  });

  const sources = new Map(), devices = new Map(), countries = new Map(), campaigns = new Map(), landing = new Map();
  const hours = Array(24).fill(0), wdVisitors = Array(7).fill(0);
  for (const v of firstByVisitor.values()) {
    inc(sources, v.source); inc(devices, v.device);
    if (v.country) inc(countries, countryName(v.country));
    if (v.utm_campaign) inc(campaigns, v.utm_campaign);
    inc(landing, v.path.replace(/^\/(okladka|edytor)\/[A-Z]{2}$/, '/$1'));
    hours[hourOf(v.at)] += 1;
    const wd = weekdayOf(v.at); if (wd >= 0) wdVisitors[wd] += 1;
  }
  const buyHours = Array(24).fill(0), wdOrders = Array(7).fill(0);
  for (const o of paid) { buyHours[hourOf(o.paid_at)] += 1; const wd = weekdayOf(o.paid_at); if (wd >= 0) wdOrders[wd] += 1; }

  // Kierunki: kto projektował album z danego kraju → ile albumów sprzedano
  const destViews = new Map(), sold = new Map();
  for (const set of pathsByVisitor.values()) { const seen = new Set(); for (const p of set) { const d = destOf(p); if (d && !seen.has(d)) { seen.add(d); inc(destViews, d); } } }
  for (const o of paid) for (const it of o.items || []) if (it.dest) inc(sold, it.dest);
  const dests = [...new Set([...destViews.keys(), ...sold.keys()])].map((d) => ({ dest: d, name: countryName(d), views: destViews.get(d) ?? 0, sold: sold.get(d) ?? 0 }))
    .sort((x, y) => y.sold - x.sold || y.views - x.views).slice(0, 15);

  const visitorsWith = (re) => [...pathsByVisitor.values()].filter((s) => [...s].some((p) => re.test(p))).length;
  const coupons = new Map();
  for (const o of paid) if (o.discount_code) inc(coupons, o.discount_code);
  const revenue = paid.reduce((s, o) => s + o.total_grosze, 0);
  const oneView = [...viewsByVisitor.values()].filter((n) => n === 1).length;
  const pageCount = new Map();
  for (const set of pathsByVisitor.values()) for (const p of set) inc(pageCount, p.replace(/^\/(okladka|edytor)\/[A-Z]{2}$/, '/$1'));

  // Mapa: województwa, powiaty i miasta
  const mapVisitors = {}, mapBuyers = {}, mapRevenue = {}, powV = {}, powB = {}, powR = {};
  const pointOf = (city, lat, lon) => (lat != null && lon != null ? [Number(lat), Number(lon)] : cityCoords(city));
  for (const v of firstByVisitor.values()) {
    if (v.region) mapVisitors[v.region] = (mapVisitors[v.region] ?? 0) + 1;
    if (v.country && v.country !== 'PL') continue;
    const pt = pointOf(v.city, v.lat, v.lon);
    const pw = pt ? powiatAt(pt[0], pt[1]) : null;
    if (pw != null) powV[pw] = (powV[pw] ?? 0) + 1;
  }
  const abroad = new Map();
  let buyersUnknown = 0;
  for (const o of paid) {
    if (o.geo_region) { mapBuyers[o.geo_region] = (mapBuyers[o.geo_region] ?? 0) + 1; mapRevenue[o.geo_region] = (mapRevenue[o.geo_region] ?? 0) + o.total_grosze; }
    else if (o.geo_country && o.geo_country !== 'PL') inc(abroad, countryName(o.geo_country));
    else buyersUnknown += 1;
    if (o.geo_country && o.geo_country !== 'PL') continue;
    const pt = pointOf(o.geo_city, o.geo_lat, o.geo_lon);
    const pw = pt ? powiatAt(pt[0], pt[1]) : null;
    if (pw != null) { powB[pw] = (powB[pw] ?? 0) + 1; powR[pw] = (powR[pw] ?? 0) + o.total_grosze; }
  }
  const cityAgg = (rows) => {
    const m = new Map();
    for (const r of rows) {
      if (!r.city) continue;
      const e = m.get(r.city) ?? { value: 0, revenue: 0, lat: 0, lon: 0, n: 0 };
      e.value += 1; e.revenue += r.amount ?? 0;
      if (r.lat != null && r.lon != null) { e.lat += Number(r.lat); e.lon += Number(r.lon); e.n += 1; }
      m.set(r.city, e);
    }
    return [...m.entries()].map(([name, e]) => { const fb = cityCoords(name); return { name, value: e.value, revenue: e.revenue, lat: e.n ? e.lat / e.n : fb?.[0] ?? null, lon: e.n ? e.lon / e.n : fb?.[1] ?? null }; }).sort((x, y) => y.value - x.value);
  };
  const cityVisitors = cityAgg([...firstByVisitor.values()].filter((v) => !v.country || v.country === 'PL'));
  const cityBuyers = cityAgg(paid.filter((o) => !o.geo_country || o.geo_country === 'PL').map((o) => ({ city: o.geo_city, lat: o.geo_lat, lon: o.geo_lon, amount: o.total_grosze })));

  // Newsletter → zakupy
  const subRows = (subs.data || []).filter((x) => !admins.emails.has(String(x.email).toLowerCase()));
  const confirmedAt = new Map(subRows.filter((x) => x.confirmed_at).map((x) => [String(x.email).toLowerCase(), x.confirmed_at]));
  const subBuyers = new Set(); let subRevenue = 0;
  for (const o of paid) { const e = String(o.email || '').toLowerCase(), c = confirmedAt.get(e); if (c && o.paid_at >= c) { subBuyers.add(e); subRevenue += o.total_grosze; } }
  const codePaid = paid.filter((o) => /^DRUGI/.test(String(o.discount_code || '').toUpperCase()));

  return {
    days, ready: !pv.error, sourcesReady,
    views: views.length, visitors, botsFiltered,
    paidOrders: paid.length, revenue,
    conversion: visitors ? paid.length / visitors : 0,
    avgOrder: paid.length ? Math.round(revenue / paid.length) : 0,
    pagesPerVisitor: visitors ? views.length / visitors : 0,
    bounce: visitors ? oneView / visitors : 0,
    daily: [...daily.entries()].map(([date, d]) => ({ date, ...d })),
    channels,
    meta: { ...meta, ads: [...ads.values()].sort((x, y) => y.revenue - x.revenue || y.orders - x.orders || y.visitors - x.visitors), placements: top(placements, 6) },
    buyers, buyerChannels: top(buyerChannels, 12),
    sources: top(sources, 12), landing: top(landing, 10), pages: top(pageCount, 12),
    hours, buyHours, weekdays: { visitors: wdVisitors, orders: wdOrders },
    dests, devices: top(devices, 3), countries: top(countries, 8),
    funnel: [
      { label: 'Odwiedzili sklep', value: visitors },
      { label: 'Wybrali kierunek (okładka / edytor)', value: visitorsWith(/^\/(okladka|edytor)/) },
      { label: 'Otworzyli edytor', value: visitorsWith(/^\/edytor/) },
      { label: 'Dodali album do koszyka', value: stepVisitors('koszyk') },
      { label: 'Weszli do koszyka', value: visitorsWith(/^\/koszyk$/) },
      { label: 'Kliknęli „Zapłać”', value: stepVisitors('zamawiam') },
      { label: 'Rozpoczęli płatność', value: ords.length },
      { label: 'Zapłacili', value: paid.length },
    ],
    newsletter: { ready: !subs.error, signups: subRows.length, confirmed: confirmedAt.size, buyers: subBuyers.size, revenue: subRevenue, codeOrders: codePaid.length, codeRevenue: codePaid.reduce((s, o) => s + o.total_grosze, 0) },
    coupons: top(coupons), campaigns: top(campaigns),
    map: { visitors: mapVisitors, buyers: mapBuyers, revenue: mapRevenue, powiatVisitors: powV, powiatBuyers: powB, powiatRevenue: powR, buyersAbroad: top(abroad, 8), buyersUnknown, cityVisitors, cityBuyers },
  };
}

/** Na żywo: kto jest teraz w sklepie. */
export async function getLive() {
  const a = db();
  const now = Date.now();
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { ...WAW, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date()).map((x) => [x.type, Number(x.value)]));
  const startOfDay = new Date(now - (((t.hour % 24) * 60 + t.minute) * 60 + t.second) * 1000);
  const { data, error } = await a.from('page_views').select('at, visitor, country, path').gte('at', startOfDay.toISOString()).order('at', { ascending: false }).limit(5000);
  if (error) return { ready: false, activeNow: 0, todayVisitors: 0, todayViews: 0 };
  const blocked = excludedCountries();
  const rows = (data || []).filter((r) => (!r.country || !blocked.has(r.country)) && !String(r.path || '').startsWith('/_e/'));
  return {
    ready: true,
    activeNow: new Set(rows.filter((r) => now - new Date(r.at).getTime() < 5 * 60 * 1000).map((r) => r.visitor)).size,
    todayVisitors: new Set(rows.map((r) => r.visitor)).size,
    todayViews: rows.length,
  };
}
