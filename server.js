// server.js
// Express server for Railway (and any other persistent-process host)
// Replaces the Vercel serverless api/generate-pdf.js handler
//
// Routes:
//   GET  /health            → { status: "ok" }
//   POST /api/generate-pdf  → { fileUrl: string }

import express              from 'express';
import chromium             from '@sparticuz/chromium';
import puppeteer            from 'puppeteer-core';
import { existsSync, statSync, readFileSync } from 'fs';
import fs                   from 'fs/promises';
import path                 from 'path';
import crypto               from 'crypto';
import sharp                from 'sharp';
import { fileURLToPath }    from 'url';
import { cors, requireCaller, rateLimit, guardPageRequests } from './security.js';
import { shopApi, mediaUploadDir } from './shop-api.js';
import { prelaunchGate } from './gate.js';
import { checkoutApi } from './checkout.js';
import { growthApi } from './growth/index.js';
import { placesApi } from './places.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// ── PDF storage (Railway Volume) ────────────────────────────────────────────
// PDF_STORAGE_DIR musi wskazywać na ścieżkę zamontowanego Volume w Railway
// (Settings → Volumes → Mount Path, np. "/data"). Domyślnie "/data/pdfs".
const PDF_DIR = process.env.PDF_STORAGE_DIR || '/data/pdfs';

// Bazowy publiczny URL używany do budowania linku do pliku (Gelato/Shopify
// muszą mieć dostęp z zewnątrz). Domyślnie ta sama domena Railway co reszta API.
const PUBLIC_BASE_URL =
  process.env.PUBLIC_BASE_URL ||
  'https://patternto-backend-production.up.railway.app';

// Ile dni trzymamy wygenerowane PDF-y zanim zostaną automatycznie usunięte.
const RETENTION_DAYS = parseInt(process.env.PDF_RETENTION_DAYS || '60', 10);

async function ensurePdfDir() {
  await fs.mkdir(PDF_DIR, { recursive: true });
}

// ── Sprzątanie starych plików (żeby Volume się nie zapychał) ────────────────
async function cleanupOldFiles() {
  try {
    await ensurePdfDir();
    const files = await fs.readdir(PDF_DIR);
    const now = Date.now();
    let removed = 0;
    for (const f of files) {
      const fp = path.join(PDF_DIR, f);
      const stat = await fs.stat(fp);
      if (!stat.isFile()) continue;
      const ageDays = (now - stat.mtimeMs) / (1000 * 60 * 60 * 24);
      if (ageDays > RETENTION_DAYS) {
        await fs.unlink(fp);
        removed++;
      }
    }
    // Pliki do druku z opłaconych zamówień (DATA_DIR/zamowienia/<nr>/) – dłużej, na wypadek reklamacji
    const ORDER_DAYS = parseInt(process.env.ORDER_FILES_RETENTION_DAYS || '180', 10);
    const ordersDir = path.join(process.env.DATA_DIR || path.dirname(PDF_DIR), 'zamowienia');
    for (const dir of await fs.readdir(ordersDir).catch(() => [])) {
      const dp = path.join(ordersDir, dir);
      for (const f of await fs.readdir(dp).catch(() => [])) {
        const fp = path.join(dp, f);
        const st = await fs.stat(fp).catch(() => null);
        if (st?.isFile() && (now - st.mtimeMs) / 86_400_000 > ORDER_DAYS) { await fs.unlink(fp); removed++; }
      }
      await fs.rmdir(dp).catch(() => {}); // usuwa tylko pusty folder
    }
    if (removed > 0) {
      console.log(`[cleanup] usunięto ${removed} plik(ów) (albumy: ${RETENTION_DAYS} dni, zamówienia: ${ORDER_DAYS} dni)`);
    }
  } catch (err) {
    console.error('[cleanup] błąd:', err);
  }
}

// ── Express app ───────────────────────────────────────────────────────────────
const app = express();

// Parse JSON bodies — Railway/Express doesn't have Vercel's automatic parsing.
// 50 MB limit to accommodate base64-encoded photos embedded in HTML.
// Webhook Stripe potrzebuje surowego body (podpis), więc omija parser JSON
const jsonBody = express.json({ limit: '50mb' });
app.use((req, res, next) => (req.path === '/api/stripe/webhook' ? next() : jsonBody(req, res, next)));

// CORS — tylko domeny sklepu (lista w security.js / ALLOWED_ORIGINS)
app.set('trust proxy', true);
app.use(cors);

// ── Tryb przed startem: Google i inne wyszukiwarki NIE indeksują strony ──────
// Domyślnie włączony. Gdy sklep ruszy, ustaw w Railway zmienną SITE_LIVE=1.
const SITE_LIVE = process.env.SITE_LIVE === '1';
if (!SITE_LIVE) app.use((_req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
app.get('/robots.txt', (req, res) => {
  const base = (process.env.PUBLIC_BASE_URL || `https://${req.get('host')}`).replace(/\/$/, '');
  res.type('text/plain').send(SITE_LIVE
    ? `User-agent: *\nDisallow: /admin\nDisallow: /konto\nDisallow: /koszyk\nDisallow: /api/\nDisallow: /wiadomosc/\nSitemap: ${base}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n');
});
app.get('/sitemap.xml', (req, res) => {
  const base = (process.env.PUBLIC_BASE_URL || `https://${req.get('host')}`).replace(/\/$/, '');
  const urls = ['/', '/jak-to-dziala', '/o-nas', '/faq', '/kontakt', '/regulamin', '/polityka-prywatnosci', '/zwroty-i-reklamacje', '/dostawa'];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`);
});

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// ── Nowy sklep (bez Shopify): edytor i strony sklepu z folderu store/ ────────
const STORE_DIR = path.join(__dirname, 'store');
const DATA_DIR = process.env.DATA_DIR || path.dirname(PDF_DIR);
// Przed startem: wszyscy widzą /wkrotce, pełna strona tylko z hasłem (SITE_PASSWORD). Start: SITE_LIVE=1
app.use(prelaunchGate({ dataDir: DATA_DIR, storeDir: STORE_DIR }));
app.use(checkoutApi({ pdfDir: PDF_DIR, dataDir: DATA_DIR }));
app.use(growthApi({ storeDir: STORE_DIR, dataDir: DATA_DIR }));
app.use(placesApi({ storeDir: STORE_DIR, dataDir: DATA_DIR }));
const PAGES = {
  '/': 'home.html', '/edytor': 'editor.html', '/koszyk': 'cart.html',
  '/jak-to-dziala': 'jak-to-dziala.html', '/o-nas': 'o-nas.html', '/faq': 'faq.html', '/kontakt': 'kontakt.html',
  '/logowanie': 'auth.html', '/rejestracja': 'auth.html', '/nie-pamietam-hasla': 'auth.html', '/konto': 'auth.html', '/konto/nowe-haslo': 'auth.html',
  '/admin': 'admin.html',
  '/regulamin': 'legal.html', '/polityka-prywatnosci': 'legal.html', '/polityka-cookies': 'legal.html',
  '/zwroty-i-reklamacje': 'legal.html', '/dostawa': 'legal.html', '/nota-prawna': 'legal.html',
};
PAGES['/auth/callback'] = 'auth.html';
PAGES['/okladka'] = 'okladka.html';
PAGES['/albumy'] = 'albumy.html';
PAGES['/swieta-i-okazje'] = 'okazje.html';
PAGES['/kolekcje'] = 'kolekcje.html';
PAGES['/zamowienie/dziekujemy'] = 'dziekujemy.html';
app.get('/favicon.ico', (_req, res) => res.sendFile(path.join(STORE_DIR, 'img', 'favicon-32.png'), { maxAge: '7d' }));
app.get('/wiadomosc/:token', (_req, res) => res.sendFile(path.join(STORE_DIR, 'wiadomosc.html')));
// Strony HTML z wersją przy plikach JS/CSS (?v=skrót treści), żeby telefony nie trzymały starego edytora w pamięci
const assetVer = new Map();
function verOf(rel) {
  const f = path.join(STORE_DIR, rel);
  try {
    const st = statSync(f), key = `${rel}:${st.mtimeMs}:${st.size}`;
    let v = assetVer.get(key);
    if (!v) { v = crypto.createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 10); assetVer.set(key, v); }
    return v;
  } catch { return ''; }
}
for (const [route, file] of Object.entries(PAGES)) {
  app.get(route, (_req, res) => {
    let html;
    try { html = readFileSync(path.join(STORE_DIR, file), 'utf8'); } catch { return res.status(404).end(); }
    html = html.replace(/(src|href)="\/store\/([^"?#]+\.(?:js|css))"/g, (m, attr, rel) => { const v = verOf(rel); return v ? `${attr}="/store/${rel}?v=${v}"` : m; });
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  });
}
// Przeglądarkowa wersja Supabase (logowanie) – z node_modules, bez CDN
app.use('/store/vendor', express.static(path.join(__dirname, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd'), { maxAge: '1d' }));
// Zdjęcia HEIC z iPhone'a – konwerter ładowany w edytorze tylko wtedy, gdy jest potrzebny
app.get('/store/vendor/heic-to.js', (_req, res) => res.sendFile(path.join(__dirname, 'node_modules', 'heic-to', 'dist', 'iife', 'heic-to.js'), { maxAge: '7d' }));
// API sklepu: kontakt, cennik, rabaty, panel admina
app.use(shopApi({ dataDir: DATA_DIR, assetsDir: path.join(__dirname, 'assets') }));
// Lekkie wersje wzorów i grafik do edytora (oryginały mają po kilka–kilkanaście MB i idą tylko do druku).
// /assets/min/<wzory|okladki|stickers>/<s|m>/<plik>  ->  WEBP: s = miniatura 320 px, m = podgląd 1800 px.
// Robione raz na żądanie i trzymane na Volume (DATA_DIR/miniatury); nazwa pliku z hashem, więc cache „na zawsze”.
const MIN_KINDS = { wzory: 'wzory', okladki: 'okladki', stickers: 'stickers', 'gotowe-okladki': 'gotowe-okladki' };
const MIN_SIZES = { s: 320, g: 560, m: 1800 };
const minJobs = new Map();
app.get('/assets/min/:kind/:size/:name', async (req, res) => {
  const { kind, size, name } = req.params;
  if (!MIN_KINDS[kind] || !MIN_SIZES[size] || !/^[\w.\- ]+\.(png|jpe?g|webp)$/i.test(name) || name.includes('..')) return res.sendStatus(404);
  const src = [mediaUploadDir(DATA_DIR, kind), path.join(__dirname, 'assets', kind)].map((d) => path.join(d, name)).find((f) => existsSync(f));
  if (!src) return res.sendStatus(404);
  // data zmiany pliku w nazwie: po podmianie oryginału (np. nowy podgląd okładki) miniatura robi się od nowa
  const ver = Math.round((await fs.stat(src)).mtimeMs);
  const out = path.join(DATA_DIR, 'miniatury', kind, size, name.replace(/\.[a-z]+$/i, `-${ver}.webp`));
  try {
    if (!existsSync(out)) {
      if (!minJobs.has(out)) {
        minJobs.set(out, (async () => {
          await fs.mkdir(path.dirname(out), { recursive: true });
          const tmp = out + '.' + process.pid + '.tmp';
          await sharp(src, { limitInputPixels: false }).resize({ width: MIN_SIZES[size], height: MIN_SIZES[size], fit: 'inside', withoutEnlargement: true })
            .webp({ quality: size === 's' ? 70 : 82, alphaQuality: 90 }).toFile(tmp);
          await fs.rename(tmp, out);
        })().finally(() => minJobs.delete(out)));
      }
      await minJobs.get(out);
    }
    res.set('Cache-Control', kind === 'gotowe-okladki' ? 'public, max-age=3600' : 'public, max-age=31536000, immutable');
    res.type('image/webp').sendFile(out);
  } catch (err) { console.error('miniatura', name, err.message); res.redirect(`/assets/${kind}/${encodeURIComponent(name)}`); }
});
// Wzory i grafiki wgrane z panelu admina (Railway Volume) – pod tymi samymi adresami co pliki z repo
// Lista kategorii/ukrytych wzorów – zawsze świeża (po zmianie od razu u klientów)
app.get('/assets/wzory/kategorie.json', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'assets', 'wzory', 'kategorie.json')));
app.use('/assets/wzory', express.static(mediaUploadDir(DATA_DIR, 'wzory'), { maxAge: '1d' }));
app.use('/assets/okladki', express.static(mediaUploadDir(DATA_DIR, 'okladki'), { maxAge: '1d' }));
app.use('/assets/gotowe-okladki', express.static(mediaUploadDir(DATA_DIR, 'gotowe-okladki'), { maxAge: '7d' }));
app.use('/store', express.static(STORE_DIR, { maxAge: '5m' }));

// Listy plików do edytora: naklejki, wzory okładki, grafiki na okładkę.
// Wystarczy wrzucić plik do folderu assets/<folder> – edytor sam go pokaże.
const MEDIA_DIRS = { naklejki: 'stickers', wzory: 'wzory', okladki: 'okladki' };
const MEDIA_EXT = /\.(png|jpe?g|webp|svg)$/i;
// Wymiary wzorów (z nagłówka PNG/JPG/WEBP) – duże pliki edytor rozciąga na całą okładkę zamiast powtarzać
async function imageSize(file) {
  let fh;
  try {
    fh = await fs.open(file, 'r');
    const { buffer: b, bytesRead } = await fh.read(Buffer.alloc(65536), 0, 65536, 0);
    if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
    // SVG-kafelek: data-pt-mm = domyślna szerokość kafelka na okładce (mm)
    const head = b.toString('utf8', 0, Math.min(bytesRead, 4096));
    const svg = head.match(/<svg\b[^>]*>/);
    if (svg) {
      const num = (k) => Number((svg[0].match(new RegExp(`\\s${k}="([\\d.]+)`)) || [])[1]) || 0;
      return [num('width'), num('height'), num('data-pt-mm')];
    }
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const t = b.toString('ascii', 12, 16);
      if (t === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
      if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
      if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < bytesRead - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* brak pliku */ } finally { await fh?.close(); }
  return null;
}
app.get('/api/media-rozmiary/wzory', async (_req, res) => {
  const out = {};
  for (const dir of [path.join(__dirname, 'assets', 'wzory'), mediaUploadDir(DATA_DIR, 'wzory')]) {
    let names = [];
    try { names = (await fs.readdir(dir)).filter((f) => MEDIA_EXT.test(f)); } catch { continue; }
    for (const n of names) {
      const s = await imageSize(path.join(dir, n));
      if (!s) continue;
      // Kafelek rastrowy: domyślna szerokość w nazwie pliku, np. „kokardy-k324.png” = 324 mm
      const k = n.match(/-k(\d+)\.(png|jpe?g|webp)$/i);
      if (k) s[2] = Number(k[1]);
      out[n] = s;
    }
  }
  res.set('Cache-Control', 'no-cache').json(out);
});
app.get('/api/media/:kind', async (req, res) => {
  const dir = MEDIA_DIRS[req.params.kind];
  if (!dir) return res.status(404).json({ error: 'Unknown media kind' });
  const list = async (p) => { try { return await fs.readdir(p); } catch { return []; } };
  const names = new Set([
    ...(await list(path.join(__dirname, 'assets', dir))),
    ...(dir === 'stickers' ? [] : await list(mediaUploadDir(DATA_DIR, dir))),
  ]);
  const files = [...names]
    .filter((f) => MEDIA_EXT.test(f) && !f.startsWith('.') && !(dir === 'stickers' && !/^s\d+\.png$/.test(f)))
    .sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));
  res.set('Cache-Control', 'no-cache').json(files);
});

// ── Static assets (logo, stickers) ──────────────────────────────────────────
// Served at https://<railway-domain>/assets/... — used by the editor frontend
app.use('/assets', express.static(path.join(__dirname, 'assets'), { maxAge: '1h' }));

// ── POST /api/generate-pdf ────────────────────────────────────────────────────
app.post('/api/generate-pdf', requireCaller, rateLimit, async (req, res) => {
  // ── Validate input ──────────────────────────────────────────────────────────
  const { html } = req.body ?? {};

  if (!html || typeof html !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid body field: html (string required)' });
  }

  if (html.length > 50_000_000) {
    return res.status(413).json({ error: 'HTML payload too large (max 50 MB)' });
  }

  let browser = null;

  try {
    // ── Resolve Chromium executable ───────────────────────────────────────────────
    // Priority:
    //   1. CHROMIUM_PATH env var        — explicit override via Railway dashboard
    //   2. /usr/bin/chromium-browser    — standard Debian/Ubuntu package
    //   3. /usr/bin/google-chrome       — if Google Chrome is installed instead
    //   4. @sparticuz/chromium          — bundled binary (always available, last resort)
    const SYSTEM_PATHS = [
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
    ];

    const executablePath =
      process.env.CHROMIUM_PATH ||
      SYSTEM_PATHS.find(p => existsSync(p)) ||
      await chromium.executablePath();

    browser = await puppeteer.launch({
      args: [
        ...chromium.args,
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',          // avoids /dev/shm size issues in containers
        '--disable-gpu',
        '--no-first-run',
        '--no-zygote',
        '--disable-extensions',
        // Note: '--single-process' is intentionally omitted for Railway.
        // It was required on Vercel Lambda (no fork) but causes instability
        // on persistent-process hosts that do have proper process support.
      ],
      defaultViewport: chromium.defaultViewport,
      executablePath,
      headless: true,
    });

    const page = await browser.newPage();
    await guardPageRequests(page);
    page.setDefaultNavigationTimeout(30_000);

    // Load the HTML directly — base64 images are inline so no network needed
    await page.setContent(html, {
      waitUntil: 'networkidle0',
      timeout:   30_000,
    });

    // Wait for any lazily-decoded images
    await page.evaluate(() =>
      Promise.all(
        Array.from(document.images)
          .filter(img => !img.complete)
          .map(img => new Promise(resolve => {
            img.onload = img.onerror = resolve;
          }))
      )
    );

    // ── Miniatura przodu okładki (koszyk, Stripe, panel) – błąd nie blokuje PDF-a ──
    let thumbBuffer = null;
    try {
      const box = await page.evaluate(() => {
        const c = document.querySelector('.cover-page');
        if (!c) return null;
        const r = c.getBoundingClientRect();
        // Widoczny przód: od grzbietu do zawinięcia z prawej, bez zawinięć u góry i u dołu
        const W = parseFloat(c.dataset.coverW), fx = parseFloat(c.dataset.frontX);
        const H = parseFloat(c.dataset.coverH) || 326, wr = parseFloat(c.dataset.wrap) || 0;
        const from = W > 0 && fx > 0 ? fx / W : 0.52, to = W > 0 ? 1 - wr / W : 1, top = wr / H;
        return { x: r.left + window.scrollX + r.width * from, y: r.top + window.scrollY + r.height * top, width: r.width * (to - from), height: r.height * (1 - 2 * top) };
      });
      if (box && box.width > 50) thumbBuffer = await page.screenshot({ type: 'jpeg', quality: 82, captureBeyondViewport: true, clip: { ...box, scale: Math.min(1, 480 / box.width) } });
    } catch (e) { console.warn('[generate-pdf] miniatura:', e.message); }

    // ── Generate PDF ──────────────────────────────────────────────────────────
    // preferCSSPageSize: true → Chromium honors the @page CSS rules defined in
    // editor.js (default @page { size:216mm 286mm } for interior/endpaper pages,
    // and @page cover { size:...mm ...mm } for the cover page). This allows a
    // single PDF to contain mixed page sizes (Cel #3 — dynamiczna okładka).
    // Do NOT hardcode width/height here — that would override the CSS and force
    // every page (including the cover) to the interior page size.
    const pdfBuffer = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      margin: {
        top:    '0',
        right:  '0',
        bottom: '0',
        left:   '0',
      },
    });

    await browser.close();
    browser = null;

    // ── Zapis na Railway Volume ─────────────────────────────────────────────
    await ensurePdfDir();

    const timestamp = Date.now();
    const suffix    = crypto.randomBytes(12).toString('hex'); // nie do odgadnięcia – w pliku są zdjęcia klienta
    const filename  = `album_${timestamp}_${suffix}.pdf`;
    const filePath  = path.join(PDF_DIR, filename);

    await fs.writeFile(filePath, pdfBuffer);
    let thumbUrl = null;
    if (thumbBuffer) {
      try { await fs.writeFile(filePath.replace(/\.pdf$/, '.jpg'), thumbBuffer); thumbUrl = `${PUBLIC_BASE_URL}/files/${filename.replace(/\.pdf$/, '.jpg')}`; }
      catch (e) { console.warn('[generate-pdf] zapis miniatury:', e.message); }
    }

    const fileUrl = `${PUBLIC_BASE_URL}/files/${filename}`;

    console.log(`[generate-pdf] saved: ${fileUrl} (${(pdfBuffer.length / 1024 / 1024).toFixed(2)} MB)`);

    return res.status(200).json({ fileUrl, thumbUrl });

  } catch (err) {
    console.error('[generate-pdf] error:', err);

    if (browser) {
      try { await browser.close(); } catch (_) {}
    }

    if (err.message?.includes('Protocol error') || err.message?.includes('Target closed')) {
      return res.status(500).json({ error: 'PDF generation failed: browser crashed. Try reducing image count.' });
    }
    if (err.code === 'ENOSPC') {
      return res.status(507).json({ error: 'Storage full: Railway Volume out of space.' });
    }

    return res.status(500).json({ error: 'Internal server error', detail: err.message });
  }
});

// ── GET /files/:filename — serwuje zapisane PDF-y (Gelato/Shopify je stąd pobierają) ──
app.get('/files/:filename', async (req, res) => {
  // Zabezpieczenie przed path traversal (np. ../../etc/passwd)
  const filename = path.basename(req.params.filename);
  const filePath = path.join(PDF_DIR, filename);

  try {
    await fs.access(filePath);
  } catch {
    return res.status(404).json({ error: 'File not found' });
  }

  if (/\.jpg$/i.test(filename)) {
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
  } else {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  }
  res.sendFile(filePath);
});

// ── 404: ładna strona dla ludzi, JSON dla API ─────────────────────────────────
app.use((req, res) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/') && req.accepts('html')) {
    return res.status(404).sendFile(path.join(STORE_DIR, '404.html'));
  }
  res.status(404).json({ error: 'Not found' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`[server] listening on port ${PORT}`);
  console.log(`[server] PDF storage dir: ${PDF_DIR}`);
  console.log(`[server] public base URL: ${PUBLIC_BASE_URL}`);
  await ensurePdfDir();
  cleanupOldFiles(); // raz przy starcie
  setInterval(cleanupOldFiles, 24 * 60 * 60 * 1000); // potem raz dziennie
});
