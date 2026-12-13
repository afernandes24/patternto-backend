// security.js
// Zabezpieczenia endpointu /api/generate-pdf:
//   1. allowedOrigin   – CORS + sprawdzenie nagłówka Origin (tylko sklep może generować PDF)
//   2. requireCaller   – żądania bez Origin (skrypty, curl) tylko z kluczem PDF_API_KEY lub z localhost
//   3. rateLimit       – limit zapytań na adres IP
//   4. guardPageRequests – Chromium nie pobierze file://, localhost ani adresów z sieci wewnętrznej (SSRF)

import net from 'net';

// ── 1. Dozwolone domeny ────────────────────────────────────────────────────────
// ALLOWED_ORIGINS="https://patternto.com,https://www.patternto.com"  – własna lista
// ALLOWED_ORIGINS="*"                                                 – wyłącza sprawdzanie (awaryjnie)
const DEFAULT_ORIGINS = [
  'https://patternto.pl',
  'https://www.patternto.pl',
  'https://patternto.com',
  'https://www.patternto.com',
];
// Nowy sklep jest serwowany z tego samego serwera – jego domena też jest dozwolona
if (process.env.PUBLIC_BASE_URL) {
  try { DEFAULT_ORIGINS.push(new URL(process.env.PUBLIC_BASE_URL).origin); } catch {}
}
DEFAULT_ORIGINS.push('https://patternto-backend-production.up.railway.app');
// Podglądy motywu i panel Shopify
const DEFAULT_ORIGIN_PATTERNS = [
  /^https:\/\/[a-z0-9-]+\.myshopify\.com$/i,
  /^https:\/\/[a-z0-9-]+\.shopifypreview\.com$/i,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
];

const envOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

export const ORIGIN_CHECK_DISABLED = envOrigins.includes('*');

export function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ORIGIN_CHECK_DISABLED) return true;
  const o = origin.replace(/\/$/, '');
  if (envOrigins.length) return envOrigins.includes(o);
  return DEFAULT_ORIGINS.includes(o) || DEFAULT_ORIGIN_PATTERNS.some((re) => re.test(o));
}

export function cors(req, res, next) {
  const origin = req.get('Origin');
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}

// ── 2. Kto może wywołać generowanie PDF ────────────────────────────────────────
const API_KEY = process.env.PDF_API_KEY || '';

function clientIp(req) {
  const fwd = req.get('X-Forwarded-For');
  return (fwd ? fwd.split(',')[0] : req.socket.remoteAddress || '').trim();
}

function isLoopback(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function requireCaller(req, res, next) {
  const origin = req.get('Origin');
  if (origin) {
    if (isAllowedOrigin(origin)) return next();
    console.warn(`[security] odrzucono Origin: ${origin}`);
    return res.status(403).json({ error: 'Origin not allowed' });
  }
  // Brak Origin = wywołanie spoza przeglądarki (skrypt, curl)
  if (API_KEY && req.get('X-API-Key') === API_KEY) return next();
  if (!req.get('X-Forwarded-For') && isLoopback(clientIp(req))) return next(); // lokalne testy
  if (ORIGIN_CHECK_DISABLED) return next();
  return res.status(403).json({ error: 'Forbidden' });
}

// ── 3. Limit zapytań ───────────────────────────────────────────────────────────
// PDF_RATE_LIMIT=30 (zapytań) na PDF_RATE_WINDOW_MIN=15 (minut) z jednego IP
const LIMIT = parseInt(process.env.PDF_RATE_LIMIT || '30', 10);
const WINDOW_MS = parseInt(process.env.PDF_RATE_WINDOW_MIN || '15', 10) * 60 * 1000;
const hits = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    const fresh = list.filter((t) => now - t < WINDOW_MS);
    if (fresh.length) hits.set(ip, fresh); else hits.delete(ip);
  }
}, 60 * 1000).unref();

export function rateLimit(req, res, next) {
  const ip = clientIp(req);
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) {
    res.setHeader('Retry-After', Math.ceil((WINDOW_MS - (now - list[0])) / 1000));
    console.warn(`[security] limit zapytań dla ${ip}`);
    return res.status(429).json({ error: 'Too many requests, try again later' });
  }
  list.push(now);
  hits.set(ip, list);
  next();
}

// ── 4. Ochrona przed SSRF w Chromium ───────────────────────────────────────────
function isPrivateHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local')) return true;
  if (net.isIPv4(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(h)) {
    return h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') ||
      h.startsWith('::ffff:');
  }
  return false;
}

export function isBlockedUrl(url) {
  let u;
  try { u = new URL(url); } catch { return true; }
  if (u.protocol === 'data:' || u.protocol === 'blob:' || url === 'about:blank') return false;
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return true; // file:, ftp:, chrome: …
  return isPrivateHost(u.hostname);
}

export async function guardPageRequests(page) {
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (request.isInterceptResolutionHandled()) return;
    const url = request.url();
    if (isBlockedUrl(url)) {
      console.warn(`[security] zablokowano zasób: ${url.slice(0, 120)}`);
      return request.abort('blockedbyclient');
    }
    request.continue();
  });
}
