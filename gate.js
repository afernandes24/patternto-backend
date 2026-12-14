// gate.js – strona „Wkrótce otwarcie” przed startem sklepu.
// Każdy widzi tylko /wkrotce (z zapisem na maila). Pełna strona po wpisaniu hasła.
//
// Zmienne w Railway:
//   SITE_PASSWORD  – hasło do podglądu pełnej strony (dla Was)
//   SITE_LIVE=1    – start sklepu: bramka znika, Google może indeksować
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import express from 'express';
import { notifyOwner } from './mailer.js';

const COOKIE = 'pt_podglad';
const OPEN_PATHS = [/^\/health$/, /^\/robots\.txt$/, /^\/wkrotce/, /^\/api\/wkrotce\//, /^\/store\/(fonts\/|img\/|fonts\.css$|site\.css$|wkrotce\.)/, /^\/files\//, /^\/api\/stripe\/webhook$/, /^\/api\/gelato\/webhook$/, /^\/zamowienia-pliki\//, /^\/favicon/,
  // Dokumenty prawne są widoczne także przed startem (Stripe i klienci z listy mogą je przeczytać)
  /^\/(regulamin|polityka-prywatnosci|polityka-cookies|zwroty-i-reklamacje|dostawa|nota-prawna)\/?$/, /^\/store\/(common|legal)\.js$/, /^\/api\/(config|ustawienia)$/,
  // Licznik wejść, newsletter (zapis z „Wkrótce”, potwierdzenie, wypis) i kody QR działają też przed startem
  /^\/api\/stat$/, /^\/api\/newsletter(\/|$)/, /^\/newsletter\/(potwierdz|wypisz)$/, /^\/opinia$/, /^\/api\/opinia$/, /^\/store\/opinia\.js$/, /^\/assets\/opinie\//, /^\/store\/(newsletter|growth)\.js$/, /^\/qr\//];

const isLive = () => process.env.SITE_LIVE === '1';
const token = () => crypto.createHmac('sha256', String(process.env.SITE_PASSWORD || '')).update('patternto-podglad').digest('hex').slice(0, 40);
const readCookie = (req) => (req.get('cookie') || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

function limiter(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = (req.get('X-Forwarded-For') || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Za dużo prób. Spróbuj za kilka minut.' });
    list.push(now); hits.set(ip, list); next();
  };
}

export function prelaunchGate({ dataDir, storeDir }) {
  const r = express.Router();
  const listFile = path.join(dataDir, 'zapisy-wkrotce.json');
  const readList = async () => { try { return JSON.parse(await fs.readFile(listFile, 'utf8')); } catch { return []; } };

  r.get('/wkrotce', (req, res) => {
    if (isLive()) return res.redirect('/');
    res.set('Cache-Control', 'no-store').sendFile(path.join(storeDir, 'wkrotce.html'));
  });

  // Zapis na powiadomienie o starcie
  r.post('/api/wkrotce/zapis', express.json({ limit: '4kb' }), limiter(5, 15 * 60 * 1000), async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    if (req.body?.website) return res.json({ ok: true });
    if (!isEmail(email)) return res.status(400).json({ error: 'Podaj poprawny adres e-mail.' });
    if (!req.body?.zgoda) return res.status(400).json({ error: 'Zaznacz zgodę na wiadomość o starcie sklepu.' });
    const list = await readList();
    if (!list.some((x) => x.email === email)) {
      list.push({ email, at: new Date().toISOString() });
      await fs.mkdir(dataDir, { recursive: true });
      await fs.writeFile(listFile, JSON.stringify(list, null, 1));
      notifyOwner('Nowy zapis „Wkrótce otwarcie”', [email, `Na liście: ${list.length} os.`]).catch(() => {});
    }
    res.json({ ok: true });
  });

  // Wejście hasłem (dla Was)
  r.post('/api/wkrotce/wejdz', express.json({ limit: '2kb' }), limiter(8, 15 * 60 * 1000), (req, res) => {
    const pass = String(req.body?.haslo || '');
    const real = String(process.env.SITE_PASSWORD || '');
    const ok = real && pass.length === real.length && crypto.timingSafeEqual(Buffer.from(pass), Buffer.from(real));
    if (!ok) return res.status(401).json({ error: 'Nieprawidłowe hasło.' });
    const secure = req.secure || req.get('x-forwarded-proto') === 'https';
    res.set('Set-Cookie', `${COOKIE}=${token()}; Path=/; Max-Age=${180 * 24 * 3600}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
    res.json({ ok: true });
  });

  // Lista zapisów dla panelu admina (to samo hasło co podgląd)
  r.get('/api/wkrotce/lista', async (req, res) => {
    if (!process.env.SITE_PASSWORD || readCookie(req) !== token()) return res.status(404).json({ error: 'Nie znaleziono.' });
    res.json(await readList());
  });

  // Bramka: wszystko inne tylko z ciasteczkiem podglądu
  r.use((req, res, next) => {
    if (isLive() || OPEN_PATHS.some((re) => re.test(req.path))) return next();
    if (process.env.SITE_PASSWORD && readCookie(req) === token()) return next();
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Sklep jeszcze nie jest otwarty.' });
    if (req.method === 'GET' && (req.accepts(['html', 'json']) === 'html')) return res.redirect(302, '/wkrotce');
    res.status(404).end();
  });
  return r;
}
