// growth/reviews.js – opinie klientów (jak w Aktach): link z maila po zakupie (bez logowania),
// ocena 1–5, tekst, podpis i zdjęcie albumu. Admin zatwierdza, zatwierdzone widać na stronie.
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import express from 'express';
import { sendEmail, layout, notifyOwner } from '../mailer.js';
import { requireAdmin } from '../shop-api.js';
import { db, siteUrl, esc, isEmail, getSetting, setSetting, personalCode, warsawDate, COUNTRIES_PL, PAID } from './core.js';

const secret = () => process.env.REVIEW_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev';
export const reviewToken = (email) => crypto.createHmac('sha256', secret()).update(`opinia:${String(email).toLowerCase()}`).digest('hex').slice(0, 32);
function checkToken(email, token) {
  const a = Buffer.from(reviewToken(email)), b = Buffer.from(String(token || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const reviewUrl = (email, extra = '') => `${siteUrl()}/opinia?e=${encodeURIComponent(String(email).toLowerCase())}&k=${reviewToken(email)}${extra}`;

/** Gwiazdki do maila – kliknięcie otwiera stronę opinii z wybraną oceną. */
export function starsHtml(email, number) {
  const stars = [1, 2, 3, 4, 5].map((n) => `<a href="${reviewUrl(email, `&ocena=${n}${number ? `&nr=${number}` : ''}`)}" style="text-decoration:none;font-size:36px;color:#E0A03C;padding:0 4px" title="${n} z 5">★</a>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0"><tr><td style="background:#FBF7F3;border:1px solid #E0D3CB;border-radius:14px;padding:18px;text-align:center;">
    <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#45332E;">Jak oceniasz album?</p>
    <div style="line-height:1">${stars}</div>
    <p style="margin:8px 0 0;font-size:12px;color:#8A7770;">Kliknij gwiazdkę – zajmie to minutę, bez logowania. Możesz dodać zdjęcie albumu.</p>
  </td></tr></table>`;
}

const REVIEW_DEFAULTS = { thanksPercent: 20, thanksDays: 90 };
const destNames = (dests) => [...new Set(dests || [])].map((d) => COUNTRIES_PL[d] || d);

/** Zamówienia z tego adresu, które można ocenić (opłacone, bez opinii). */
async function ordersFor(email) {
  const a = db();
  const { data: orders } = await a.from('orders').select('id, number, items, status, created_at, email').in('status', PAID.filter((s) => s !== 'zwrocone')).order('created_at', { ascending: false }).limit(200);
  const mine = (orders || []).filter((o) => String(o.email || '').toLowerCase() === email);
  if (!mine.length) return [];
  const { data: revs } = await a.from('reviews').select('order_id, rating, body, author_name, photo, status').in('order_id', mine.map((o) => o.id));
  const by = new Map((revs || []).map((r) => [r.order_id, r]));
  return mine.map((o) => ({ id: o.id, number: o.number, albums: (o.items || []).map((i) => `${COUNTRIES_PL[i.dest] || i.dest} · ${i.pages} str.`), review: by.get(o.id) || null }));
}

async function thanksCode(email) {
  const s = await getSetting('reviews', REVIEW_DEFAULTS);
  if (!s.thanksPercent) return null;
  const code = personalCode('DZIEKUJE', email);
  const { data: ex } = await db().from('discount_codes').select('code').eq('code', code).maybeSingle();
  if (!ex) {
    await db().from('discount_codes').insert({ code, percent: s.thanksPercent, max_uses: 1, valid_until: warsawDate(new Date(Date.now() + s.thanksDays * 864e5)), active: true, note: `Podziękowanie za opinię ${email}` });
  }
  return { code, percent: s.thanksPercent, days: s.thanksDays };
}

function thanksMail(name, t) {
  const link = `${siteUrl()}/?kod=${encodeURIComponent(t.code)}&utm_source=mail&utm_medium=email&utm_campaign=opinia-dziekujemy`;
  return layout({
    eyebrow: 'Dziękujemy za opinię', title: `${name ? `${esc(name)}, d` : 'D'}ziękujemy!`,
    body: `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;">Każda opinia pomaga nam robić lepsze albumy, a innym podróżnikom – zdecydować się na swój. Opinię przeczytamy i pokażemy na stronie.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0"><tr><td style="background:#FBE4EA;border:2px dashed #C47A8E;border-radius:14px;padding:20px;text-align:center;">
      <p style="margin:0;font-size:12px;letter-spacing:1px;color:#C47A8E;">PODZIĘKOWANIE · −${t.percent}% NA KOLEJNY ALBUM</p>
      <p style="margin:10px 0 8px;font-family:'Courier New',monospace;font-size:26px;letter-spacing:4px;font-weight:bold;color:#45332E;">${esc(t.code)}</p>
      <p style="margin:0;font-size:12px;color:#6E5A53;">Jednorazowy, ważny ${t.days} dni. Wpisze się sam po kliknięciu przycisku.</p></td></tr></table>`,
    button: { href: link, label: 'Zrób kolejny album' },
    footer: 'PatternTo · Aleksander Fernandes, ul. Ogrodowa 43G, 81-198 Mosty',
  });
}

export function reviewsApi({ storeDir, dataDir }) {
  const r = express.Router();
  const photoDir = path.join(dataDir, 'media', 'opinie');

  r.get('/opinia', (_req, res) => res.sendFile(path.join(storeDir, 'opinia.html')));
  r.get('/assets/opinie/:file', (req, res) => {
    const f = String(req.params.file);
    if (!/^[a-f0-9-]{20,60}\.jpg$/.test(f)) return res.status(404).end();
    res.sendFile(path.join(photoDir, f), { maxAge: '30d' }, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });

  // Strona opinii: zamówienia do oceny
  r.get('/api/opinia', async (req, res) => {
    const email = String(req.query.e || '').toLowerCase();
    if (!db()) return res.status(503).json({ error: 'Baza danych nie jest podłączona.' });
    if (!isEmail(email) || !checkToken(email, req.query.k)) return res.status(403).json({ error: 'Link wygasł albo jest niepełny. Otwórz go jeszcze raz bezpośrednio z maila.' });
    try { res.json({ orders: await ordersFor(email) }); } catch (e) { console.error('[opinia]', e.message); res.status(500).json({ error: 'Nie udało się wczytać zamówień.' }); }
  });

  // Zapis opinii (zdjęcie jako JPEG w base64 – przeglądarka zmniejsza je wcześniej)
  r.post('/api/opinia', express.json({ limit: '6mb' }), async (req, res) => {
    const b = req.body || {};
    const email = String(b.e || '').toLowerCase();
    if (!db()) return res.status(503).json({ error: 'Baza danych nie jest podłączona.' });
    if (!isEmail(email) || !checkToken(email, b.k)) return res.status(403).json({ error: 'Link wygasł albo jest niepełny.' });
    const rating = Math.round(Number(b.rating));
    const body = String(b.body || '').trim().slice(0, 1500);
    const name = String(b.name || '').trim().slice(0, 40);
    if (!(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'Wybierz ocenę od 1 do 5 gwiazdek.' });
    if (body.length < 10) return res.status(400).json({ error: 'Napisz choć jedno zdanie (min. 10 znaków).' });
    if (name.length < 2) return res.status(400).json({ error: 'Podpisz się (np. imię i pierwsza litera nazwiska).' });
    const orders = await ordersFor(email);
    const order = orders.find((o) => o.id === b.orderId);
    if (!order) return res.status(404).json({ error: 'Nie znaleźliśmy tego zamówienia.' });
    if (order.review) return res.status(409).json({ error: 'To zamówienie ma już opinię. Dziękujemy!' });
    let photo = null;
    if (b.photo) {
      const m = String(b.photo).match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
      const buf = m ? Buffer.from(m[1], 'base64') : null;
      if (!buf || buf.length < 2000 || buf.length > 4.5 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return res.status(400).json({ error: 'Zdjęcie musi być w formacie JPG, do 4 MB.' });
      photo = `${crypto.randomUUID()}.jpg`;
      await fs.mkdir(photoDir, { recursive: true });
      await fs.writeFile(path.join(photoDir, photo), buf);
    }
    const { data: full } = await db().from('orders').select('items').eq('id', order.id).maybeSingle();
    const dests = [...new Set((full?.items || []).map((i) => i.dest).filter(Boolean))];
    let t = null;
    try { t = await thanksCode(email); } catch (e) { console.error('[opinia kod]', e.message); }
    const { error } = await db().from('reviews').insert({ order_id: order.id, order_number: order.number, email, dests, rating, body, author_name: name, photo, status: 'pending', thanks_code: t?.code || null });
    if (error) {
      if (photo) await fs.unlink(path.join(photoDir, photo)).catch(() => {});
      console.error('[opinia]', error.message);
      return res.status(500).json({ error: /reviews|does not exist|schema cache/.test(error.message) ? 'Opinie nie są jeszcze włączone w sklepie.' : 'Nie udało się zapisać opinii.' });
    }
    notifyOwner(`Nowa opinia ${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} – zamówienie ${order.number}`, [`${name}: ${body}`, photo ? 'Ze zdjęciem albumu.' : 'Bez zdjęcia.', 'Zatwierdź ją w panelu: Opinie.']).catch(() => {});
    if (t) sendEmail(email, `Dziękujemy za opinię – kod −${t.percent}% na kolejny album`, thanksMail(name.split(' ')[0], t), undefined, 'system').catch(() => {});
    res.json({ ok: true, code: t?.code || null, percent: t?.percent || null });
  });

  // Publiczne: zatwierdzone opinie (strona główna, wybór okładki)
  let cache = { at: 0, rows: null };
  r.get('/api/opinie', async (req, res) => {
    if (!db()) return res.json({ reviews: [], count: 0, avg: 0 });
    if (!cache.rows || Date.now() - cache.at > 60 * 1000) {
      const { data, error } = await db().from('reviews').select('id, rating, body, author_name, photo, dests, created_at').eq('status', 'approved').order('created_at', { ascending: false }).limit(300);
      cache = { at: Date.now(), rows: error ? [] : data || [] };
    }
    const all = cache.rows;
    const kraj = String(req.query.kraj || '').toUpperCase();
    const pick = /^[A-Z]{2}$/.test(kraj) ? [...all.filter((x) => (x.dests || []).includes(kraj)), ...all.filter((x) => !(x.dests || []).includes(kraj))] : all;
    const avg = all.length ? all.reduce((s, x) => s + x.rating, 0) / all.length : 0;
    res.set('Cache-Control', 'public, max-age=60').json({
      count: all.length, avg: Math.round(avg * 10) / 10,
      reviews: pick.slice(0, Math.min(24, Number(req.query.ile) || 6)).map((x) => ({
        rating: x.rating, body: x.body, author: x.author_name, date: String(x.created_at).slice(0, 10),
        photo: x.photo ? `/assets/opinie/${x.photo}` : null, dests: destNames(x.dests), match: kraj ? (x.dests || []).includes(kraj) : false,
      })),
    });
  });

  // ── Panel admina ──
  const a = express.Router();
  a.use(requireAdmin);
  a.use(express.json({ limit: '50kb' }));
  a.get('/opinie', async (req, res) => {
    const st = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : null;
    let q = db().from('reviews').select('id, order_number, email, dests, rating, body, author_name, photo, status, created_at').order('created_at', { ascending: false }).limit(500);
    if (st) q = q.eq('status', st);
    const [{ data, error }, counts, s] = await Promise.all([q, db().from('reviews').select('status').limit(5000), getSetting('reviews', REVIEW_DEFAULTS)]);
    if (error) return res.status(500).json({ error: /does not exist|schema cache/.test(error.message) ? 'Uruchom w Supabase plik supabase/opinie.sql.' : error.message });
    const c = { pending: 0, approved: 0, rejected: 0 };
    for (const x of counts.data || []) c[x.status] = (c[x.status] || 0) + 1;
    res.json({ reviews: (data || []).map((x) => ({ ...x, dests: destNames(x.dests), photo: x.photo ? `/assets/opinie/${x.photo}` : null })), counts: c, settings: { thanksPercent: s.thanksPercent, thanksDays: s.thanksDays } });
  });
  a.patch('/opinie/:id', async (req, res) => {
    const status = req.body?.status;
    if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Zły status.' });
    const { error } = await db().from('reviews').update({ status, updated_at: new Date().toISOString() }).eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    cache = { at: 0, rows: null };
    res.json({ ok: true });
  });
  a.delete('/opinie/:id', async (req, res) => {
    const { data } = await db().from('reviews').select('photo').eq('id', req.params.id).maybeSingle();
    const { error } = await db().from('reviews').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    if (data?.photo) await fs.unlink(path.join(photoDir, data.photo)).catch(() => {});
    cache = { at: 0, rows: null };
    res.json({ ok: true });
  });
  a.put('/opinie-ustawienia', async (req, res) => {
    const p = Math.min(90, Math.max(0, Math.round(Number(req.body?.thanksPercent) || 0)));
    const d = Math.min(365, Math.max(7, Math.round(Number(req.body?.thanksDays) || 90)));
    try { await setSetting('reviews', { thanksPercent: p, thanksDays: d }); res.json({ ok: true }); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  r.use('/api/admin', a);
  return r;
}
