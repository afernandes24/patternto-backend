// Podglądy gotowych okładek (przód, JPG) z edytora – do kart „wybierz okładkę” i strony głównej.
// Użycie: uruchom serwer lokalnie (SITE_LIVE=1 PORT=3999 node server.js), potem:
//   node scripts/cover_previews.mjs [http://localhost:3999] [--all]
// Bez --all robi tylko brakujące podglądy.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIR = path.join(ROOT, 'assets', 'gotowe-okladki');
const base = process.argv.find((a) => a.startsWith('http')) || 'http://localhost:3999';
const all = process.argv.includes('--all');
// --grzbiety <katalog>: zamiast przodu zapisuje pasek grzbietu (do makiet 3D, scripts/cover_mockups.py)
const spineDir = process.argv.includes('--grzbiety') ? process.argv[process.argv.indexOf('--grzbiety') + 1] : null;
if (spineDir) fs.mkdirSync(spineDir, { recursive: true });
const seeds = JSON.parse(fs.readFileSync(path.join(DIR, 'okladki.json'), 'utf8'));
// Dwa podglądy na okładkę: z nazwą kraju po angielsku (file) i po polsku (filePl)
const todo = seeds.flatMap((s) => [['en', s.file], ['pl', s.filePl]].filter(([, f]) => f && (all || !fs.existsSync(spineDir ? path.join(spineDir, f) : path.join(DIR, f)))).map(([lang, file]) => ({ ...s, lang, file })));
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
const browser = await puppeteer.launch({ executablePath: exe, args: ['--no-sandbox'], headless: true, defaultViewport: { width: 1600, height: 1100, deviceScaleFactor: 1.5 } });
for (const s of todo) {
  const p = await browser.newPage();
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => localStorage.clear());
  await p.goto(`${base}/edytor?kraj=${s.country === '*' ? 'GR' : s.country}&strony=${spineDir ? 100 : 30}&okladka=${encodeURIComponent(s.id)}&jezyk=${s.lang}`, { waitUntil: 'networkidle0' });
  await p.evaluate(() => [...document.querySelectorAll('#modalRoot button')].find((x) => /Ułożę/.test(x.textContent))?.click());
  await p.addStyleTag({ content: '.guide,.guide-label,.sel-box,.handle,.snap-line,.grid-overlay{display:none!important}' });
  await new Promise((r) => setTimeout(r, 2500));
  const pg = await p.$('#stageBox .pg');
  const b = await pg.boundingBox();
  // Tylko widoczny przód (bez zawinięcia 20 mm na tekturę) – tak okładka wygląda na gotowej książce
  const SP = spineDir ? 11 : 6;                        // grzbiet: 30 stron 6 mm, 100 stron 11 mm
  const W = 472 + SP, H = 326, WRAP = 20, frontX = 236 + SP;
  const k = b.width / W;
  const clip = { x: b.x + frontX * k, y: b.y + WRAP * k, width: (W - frontX - WRAP) * k, height: (H - 2 * WRAP) * k };
  if (spineDir) {
    // Grzbiet robimy na 100 stron (11 mm, większy napis „AUSTRIA 2026”) + po 2 mm z boków –
    // zaokrąglony grzbiet na makiecie jest szeroki, a napis ma być czytelny
    const sx = 236 - 2, sw = SP + 4;
    await p.screenshot({ path: path.join(spineDir, s.file), type: 'jpeg', quality: 90, clip: { x: b.x + sx * k, y: clip.y, width: sw * k, height: clip.height } });
    console.log('grzbiet:', s.file); await p.close(); continue;
  }
  await p.screenshot({ path: path.join(DIR, s.file), type: 'jpeg', quality: 88, clip });
  console.log('podgląd:', s.file);
  await p.close();
}
await browser.close();
