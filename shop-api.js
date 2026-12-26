import crypto from 'crypto';
// shop-api.js
// API sklepu: konfiguracja dla przeglądarki, kontakt, cennik, kody rabatowe
// oraz panel admina. Logowanie robi Supabase Auth (jak w Akta Detektywa),
// a serwer sprawdza token i flagę profiles.is_admin.
//
// Zmienne środowiskowe:
//   SUPABASE_URL, SUPABASE_ANON_KEY       – publiczne (trafiają do przeglądarki)
//   SUPABASE_SERVICE_ROLE_KEY             – tylko serwer (zapisy, panel admina)
//   SHOP_EMAIL                            – adres sklepu pokazywany klientom (np. kontakt@patternto.pl)
//   CONTACT_EMAIL                         – Twój prywatny adres na powiadomienia

import express from 'express';
import fs from 'fs/promises';
import { existsSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { signedFileUrl } from './sign.js';
import { gelatoEnabled, sendOrderToGelato, gelatoCoverDimensions, DEFAULT_PRODUCT_UID } from './gelato.js';
import { notifyOwner, emailClientReply, emailContactReceived, emailTest, mailStatus } from './mailer.js';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
// Adres pokazywany klientom (polityki, kontakt). Prywatny CONTACT_EMAIL służy tylko do powiadomień.
const CONTACT_EMAIL = process.env.SHOP_EMAIL || process.env.CONTACT_EMAIL || '';

const DEFAULT_PRICES = { basePLN: 119, perTwoPagesPLN: 3, shippingPLN: 0 };
const ORDER_STATUSES = ['nowe', 'oplacone', 'w_druku', 'wyslane', 'dostarczone', 'anulowane', 'zwrocone'];
const MESSAGE_STATUSES = ['nowa', 'przeczytana', 'odpowiedziana', 'zamknieta'];

// Błąd konfiguracji Supabase nie może wyłączyć całego sklepu (edytor i PDF działają dalej)
let admin = null;
if (SUPABASE_URL && SERVICE_KEY) {
  try {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch (err) {
    console.error('[supabase] nie udało się połączyć:', err.message);
  }
}

const notReady = (res) => res.status(503).json({ error: 'Baza danych nie jest jeszcze podłączona (Supabase).' });

// Prosty limit zapytań na IP (formularze)
function limiter(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = (req.get('X-Forwarded-For') || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Za dużo prób. Spróbuj za kilka minut.' });
    list.push(now);
    hits.set(ip, list);
    next();
  };
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');

async function getPrices() {
  if (!admin) return DEFAULT_PRICES;
  const { data } = await admin.from('settings').select('value').eq('key', 'prices').maybeSingle();
  return { ...DEFAULT_PRICES, ...(data?.value || {}) };
}

// Sprawdza token z nagłówka Authorization i flagę is_admin
async function requireAdmin(req, res, next) {
  if (!admin) return notReady(res);
  const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Zaloguj się.' });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return res.status(401).json({ error: 'Sesja wygasła. Zaloguj się ponownie.' });
  const { data: profile, error: pErr } = await admin.from('profiles').select('id, email, full_name, is_admin').eq('id', data.user.id).maybeSingle();
  if (pErr) {
    console.error('[admin] odczyt profilu:', pErr.message);
    return res.status(500).json({ error: `Baza danych odrzuciła zapytanie: ${pErr.message}. Uruchom ponownie supabase/schema.sql (sekcja „Dostęp do tabel”).` });
  }
  if (!profile?.is_admin) return res.status(404).json({ error: 'Nie znaleziono.' });
  req.adminUser = profile;
  next();
}

export function shopApi({ dataDir, assetsDir }) {
  const r = express.Router();
  const MEDIA = { wzory: 'wzory', okladki: 'okladki' };
  const uploadDir = (kind) => path.join(dataDir, 'media', MEDIA[kind]);
  const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
  const mediaHashes = async (kind) => {
    const dir = uploadDir(kind);
    let names = [];
    try { names = (await fs.readdir(dir)).filter((f) => /\.(png|jpe?g|webp|svg)$/i.test(f)); } catch { return []; }
    return Promise.all(names.map(async (name) => { const buf = await fs.readFile(path.join(dir, name)); return { name, size: buf.length, hash: sha1(buf) }; }));
  };

  // ── Publiczne ──────────────────────────────────────────────────────────────
  r.get('/api/config', (_req, res) => {
    res.json({ supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY, contactEmail: CONTACT_EMAIL, authReady: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY) });
  });

  r.get('/api/ustawienia', async (_req, res) => {
    try { res.json({ prices: await getPrices() }); } catch { res.json({ prices: DEFAULT_PRICES }); }
  });

  r.post('/api/kontakt', express.json({ limit: '20kb' }), limiter(5, 15 * 60 * 1000), async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // pułapka na boty
    const name = clean(b.name, 120), email = clean(b.email, 200), body = clean(b.message, 5000);
    const topic = clean(b.topic, 80), orderNumber = clean(b.orderNumber, 40);
    if (!name || !isEmail(email) || body.length < 5) return res.status(400).json({ error: 'Uzupełnij imię, poprawny e-mail i treść wiadomości.' });
    if (!admin) return notReady(res);
    const { data: saved, error } = await admin.from('messages').insert({ name, email, topic, order_number: orderNumber || null, body }).select('*').maybeSingle();
    if (error) { console.error('[kontakt]', error.message); return res.status(500).json({ error: 'Nie udało się wysłać. Spróbuj ponownie.' }); }
    res.json({ ok: true });
    // Maile po odpowiedzi do klienta – błąd wysyłki nie psuje formularza
    Promise.allSettled([
      notifyOwner(`Nowa wiadomość: ${topic || 'kontakt'}`, [`Od: ${name} <${email}>`, orderNumber ? `Zamówienie: ${orderNumber}` : '', body].filter(Boolean), email),
      saved ? emailContactReceived(saved) : null,
    ]);
  });

  r.post('/api/rabat', express.json({ limit: '2kb' }), limiter(20, 10 * 60 * 1000), async (req, res) => {
    const code = clean(req.body?.code, 40).toUpperCase();
    if (!code) return res.status(400).json({ error: 'Wpisz kod.' });
    if (!admin) return notReady(res);
    const { data } = await admin.from('discount_codes').select('*').eq('code', code).maybeSingle();
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date());
    if (!data || !data.active || (data.valid_until && data.valid_until < today) || (data.max_uses != null && data.used >= data.max_uses)) {
      return res.status(404).json({ error: 'Ten kod jest nieprawidłowy albo wygasł.' });
    }
    res.json({ code: data.code, percent: data.percent, amountPLN: data.amount_grosze ? data.amount_grosze / 100 : null, secondPercent: data.second_percent || null, minItems: data.min_items || 1 });
  });

  // ── Rozmowa klienta (link z maila: /wiadomosc/<token>) ─────────────────────
  async function loadThread(where) {
    const { data: m } = await admin.from('messages').select('*').match(where).maybeSingle();
    if (!m) return null;
    const { data: replies } = await admin.from('message_replies').select('author, body, created_at').eq('message_id', m.id).order('created_at', { ascending: true });
    return { m, replies: replies || [] };
  }
  r.get('/api/wiadomosc/:token', limiter(60, 10 * 60 * 1000), async (req, res) => {
    if (!admin) return notReady(res);
    if (!UUID_RE.test(req.params.token)) return res.status(404).json({ error: 'Nie znaleziono rozmowy.' });
    const t = await loadThread({ token: req.params.token });
    if (!t) return res.status(404).json({ error: 'Nie znaleziono rozmowy.' });
    res.json({ name: t.m.name, topic: t.m.topic, created_at: t.m.created_at, body: t.m.body, replies: t.replies });
  });
  r.post('/api/wiadomosc/:token', express.json({ limit: '20kb' }), limiter(10, 15 * 60 * 1000), async (req, res) => {
    if (!admin) return notReady(res);
    const body = clean(req.body?.body, 5000);
    if (!UUID_RE.test(req.params.token)) return res.status(404).json({ error: 'Nie znaleziono rozmowy.' });
    if (body.length < 2) return res.status(400).json({ error: 'Wpisz treść wiadomości.' });
    const t = await loadThread({ token: req.params.token });
    if (!t) return res.status(404).json({ error: 'Nie znaleziono rozmowy.' });
    const { error } = await admin.from('message_replies').insert({ message_id: t.m.id, author: 'client', body });
    if (error) return res.status(500).json({ error: 'Nie udało się wysłać. Spróbuj ponownie.' });
    await admin.from('messages').update({ status: 'nowa', last_activity_at: new Date().toISOString() }).eq('id', t.m.id);
    res.json({ ok: true });
    notifyOwner(`Klient odpisał: ${t.m.topic || 'rozmowa'}`, [`Od: ${t.m.name} <${t.m.email}>`, body], t.m.email).catch(() => {});
  });

  // ── Panel admina ───────────────────────────────────────────────────────────
  const a = express.Router();
  a.use(requireAdmin);
  a.use(express.json({ limit: '50kb' }));

  a.get('/me', (req, res) => res.json(req.adminUser));

  a.get('/podsumowanie', async (_req, res) => {
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const [orders, newMsgs, users, last30] = await Promise.all([
      admin.from('orders').select('id', { count: 'exact', head: true }),
      admin.from('messages').select('id', { count: 'exact', head: true }).eq('status', 'nowa'),
      admin.from('profiles').select('id', { count: 'exact', head: true }),
      admin.from('orders').select('total_grosze, status').gte('created_at', since),
    ]);
    const paid = (last30.data || []).filter((o) => !['nowe', 'anulowane'].includes(o.status));
    res.json({
      orders: orders.count || 0,
      newMessages: newMsgs.count || 0,
      users: users.count || 0,
      revenue30PLN: paid.reduce((s, o) => s + o.total_grosze, 0) / 100,
      orders30: paid.length,
    });
  });

  a.get('/zamowienia', async (req, res) => {
    let q = admin.from('orders').select('*').order('created_at', { ascending: false }).limit(200);
    if (ORDER_STATUSES.includes(req.query.status)) q = q.eq('status', req.query.status);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: error.message });
    // linki do PDF-ów podpisane – działają bez logowania tylko dla tego pliku
    res.json(data.map((o) => ({ ...o, pdf_links: (o.pdf_urls || []).map((u) => signedFileUrl(siteUrl(), u)) })));
  });
  a.patch('/zamowienia/:id', async (req, res) => {
    const patch = { updated_at: new Date().toISOString() };
    if (req.body.status !== undefined) {
      if (!ORDER_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Zły status.' });
      patch.status = req.body.status;
    }
    if (req.body.admin_note !== undefined) patch.admin_note = clean(req.body.admin_note, 2000);
    const { data, error } = await admin.from('orders').update(patch).eq('id', req.params.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });

  // Gelato: ręczne wysłanie zamówienia (szkic albo od razu do druku)
  a.post('/zamowienia/:id/gelato', async (req, res) => {
    const { data: order } = await admin.from('orders').select('*').eq('id', req.params.id).maybeSingle();
    if (!order) return res.status(404).json({ error: 'Nie znaleziono.' });
    if (!['oplacone', 'w_druku'].includes(order.status)) return res.status(400).json({ error: 'Do druku można wysłać tylko opłacone zamówienie.' });
    if (order.gelato_order_id && order.gelato_status !== 'błąd' && !req.body?.force) return res.status(409).json({ error: 'To zamówienie jest już w Gelato. Sprawdź je w panelu Gelato.' });
    try { res.json(await sendOrderToGelato(admin, order, { ordersDir: path.join(dataDir, 'zamowienia'), draft: req.body?.draft !== false })); }
    catch (err) { res.status(502).json({ error: err.message }); }
  });
  // Gelato: wymiary okładki z ich API – porównanie z edytorem
  a.get('/gelato', async (req, res) => {
    const out = { enabled: gelatoEnabled(), mode: process.env.GELATO_MODE || 'draft', productUid: process.env.GELATO_PRODUCT_UID || DEFAULT_PRODUCT_UID, webhook: Boolean(process.env.GELATO_WEBHOOK_TOKEN) };
    if (gelatoEnabled() && req.query.strony) {
      try { out.cover = await gelatoCoverDimensions(parseInt(req.query.strony, 10)); } catch (err) { out.coverError = err.message; }
    }
    res.json(out);
  });

  a.get('/wiadomosci', async (_req, res) => {
    const { data, error } = await admin.from('messages').select('*').order('last_activity_at', { ascending: false }).limit(300);
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });
  a.get('/wiadomosci/:id', async (req, res) => {
    const t = await loadThread({ id: req.params.id });
    if (!t) return res.status(404).json({ error: 'Nie znaleziono.' });
    res.json({ ...t.m, replies: t.replies, threadUrl: `${siteUrl()}/wiadomosc/${t.m.token}` });
  });
  a.post('/wiadomosci/:id/odpowiedz', async (req, res) => {
    const body = clean(req.body?.body, 5000);
    if (body.length < 2) return res.status(400).json({ error: 'Wpisz treść odpowiedzi.' });
    const t = await loadThread({ id: req.params.id });
    if (!t) return res.status(404).json({ error: 'Nie znaleziono.' });
    const history = [{ who: t.m.name || 'Ty', body: t.m.body }, ...t.replies.map((x) => ({ who: x.author === 'admin' ? 'PatternTo' : t.m.name, body: x.body }))];
    const sent = await emailClientReply(t.m, body, history);
    const { error } = await admin.from('message_replies').insert({ message_id: t.m.id, author: 'admin', body, email_sent: sent });
    if (error) return res.status(500).json({ error: 'Nie udało się zapisać odpowiedzi. Uruchom w Supabase plik supabase/maile.sql.' });
    await admin.from('messages').update({ status: 'odpowiedziana', last_activity_at: new Date().toISOString() }).eq('id', t.m.id);
    res.json({ ok: true, sent, warning: sent ? '' : `Odpowiedź zapisana, ale mail się nie wysłał (${mailStatus().lastError || 'sprawdź Resend'}).` });
  });
  a.get('/maile', (_req, res) => res.json(mailStatus()));
  a.post('/maile/test', async (req, res) => {
    const to = clean(req.body?.to, 200) || req.adminUser.email;
    if (!isEmail(to)) return res.status(400).json({ error: 'Podaj poprawny e-mail.' });
    const ok = await emailTest(to);
    res.status(ok ? 200 : 502).json(ok ? { ok: true } : { error: `Nie wysłano: ${mailStatus().lastError}` });
  });
  a.patch('/wiadomosci/:id', async (req, res) => {
    const patch = {};
    if (req.body.status !== undefined) {
      if (!MESSAGE_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Zły status.' });
      patch.status = req.body.status;
    }
    if (req.body.admin_note !== undefined) patch.admin_note = clean(req.body.admin_note, 2000);
    const { data, error } = await admin.from('messages').update(patch).eq('id', req.params.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });
  a.delete('/wiadomosci/:id', async (req, res) => {
    const { error } = await admin.from('messages').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  });

  a.get('/uzytkownicy', async (_req, res) => {
    const { data, error } = await admin.from('profiles').select('id, email, full_name, is_admin, created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });
  a.patch('/uzytkownicy/:id', async (req, res) => {
    if (req.params.id === req.adminUser.id) return res.status(400).json({ error: 'Nie możesz odebrać uprawnień sobie.' });
    const { data, error } = await admin.from('profiles').update({ is_admin: Boolean(req.body.is_admin) }).eq('id', req.params.id).select().maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });

  a.get('/ceny', async (_req, res) => res.json(await getPrices()));
  a.put('/ceny', async (req, res) => {
    const num = (v, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : null; };
    const value = { basePLN: num(req.body.basePLN, 1, 5000), perTwoPagesPLN: num(req.body.perTwoPagesPLN, 0, 500), shippingPLN: num(req.body.shippingPLN, 0, 500) };
    if (Object.values(value).some((v) => v === null)) return res.status(400).json({ error: 'Podaj poprawne kwoty.' });
    const { error } = await admin.from('settings').upsert({ key: 'prices', value, updated_at: new Date().toISOString() });
    if (error) return res.status(500).json({ error: error.message });
    res.json(value);
  });

  a.get('/rabaty', async (_req, res) => {
    const { data, error } = await admin.from('discount_codes').select('*').order('created_at', { ascending: false });
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });
  a.post('/rabaty', async (req, res) => {
    const code = clean(req.body.code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const percent = req.body.percent ? Math.round(Number(req.body.percent)) : null;
    const amount = req.body.amountPLN ? Math.round(Number(req.body.amountPLN) * 100) : null;
    const second = req.body.secondPercent ? Math.round(Number(req.body.secondPercent)) : null;
    if (code.length < 3) return res.status(400).json({ error: 'Kod musi mieć min. 3 znaki (litery, cyfry, - _).' });
    if ((percent ? 1 : 0) + (amount ? 1 : 0) + (second ? 1 : 0) !== 1) return res.status(400).json({ error: 'Wybierz jeden rodzaj rabatu: procent, kwotę albo drugi album −%.' });
    if (percent && (percent < 1 || percent > 90)) return res.status(400).json({ error: 'Procent od 1 do 90.' });
    if (second && (second < 1 || second > 100)) return res.status(400).json({ error: 'Rabat na drugi album: od 1 do 100%.' });
    const minItems = Math.max(second ? 2 : 1, Math.min(10, Math.round(Number(req.body.minItems) || 1)));
    const row = {
      code, percent, amount_grosze: amount, ...(second ? { second_percent: second } : {}), ...(minItems > 1 ? { min_items: minItems } : {}),
      max_uses: req.body.maxUses ? Math.max(1, Math.round(Number(req.body.maxUses))) : null,
      valid_until: /^\d{4}-\d{2}-\d{2}$/.test(req.body.validUntil || '') ? req.body.validUntil : null,
      note: clean(req.body.note, 200) || null,
    };
    const { data, error } = await admin.from('discount_codes').insert(row).select().maybeSingle();
    if (error) return res.status(error.code === '23505' ? 409 : 500).json({ error: error.code === '23505' ? 'Taki kod już istnieje.' : error.message });
    res.json(data);
  });
  a.patch('/rabaty/:code', async (req, res) => {
    const { data, error } = await admin.from('discount_codes').update({ active: Boolean(req.body.active) }).eq('code', req.params.code).select().maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  });
  a.delete('/rabaty/:code', async (req, res) => {
    const { error } = await admin.from('discount_codes').delete().eq('code', req.params.code);
    if (error) return res.status(500).json({ error: error.message });
    res.json({ ok: true });
  });

  // Wzory i grafiki okładek: pliki z repo (assets/…) + wgrane z panelu (Railway Volume)
  a.get('/media/:kind', async (req, res) => {
    const dir = MEDIA[req.params.kind];
    if (!dir) return res.status(404).json({ error: 'Nieznany rodzaj.' });
    const list = async (p) => { try { return (await fs.readdir(p)).filter((f) => /\.(png|jpe?g|webp|svg)$/i.test(f)); } catch { return []; } };
    const fromRepo = await list(path.join(assetsDir, dir));
    const uploaded = await list(uploadDir(req.params.kind));
    res.json([...uploaded.map((name) => ({ name, source: 'panel' })), ...fromRepo.filter((n) => !uploaded.includes(n)).map((name) => ({ name, source: 'repo' }))]);
  });
  a.post('/media/:kind', express.raw({ type: () => true, limit: '15mb' }), async (req, res) => {
    const dir = MEDIA[req.params.kind];
    if (!dir) return res.status(404).json({ error: 'Nieznany rodzaj.' });
    const original = decodeURIComponent(req.get('X-File-Name') || '');
    const ext = (original.match(/\.(png|jpe?g|webp|svg)$/i) || [])[1]?.toLowerCase();
    if (!ext || !req.body?.length) return res.status(400).json({ error: 'Dozwolone pliki: PNG, JPG, WEBP, SVG (do 15 MB).' });
    if (ext === 'svg' && /<script|on\w+\s*=|javascript:/i.test(req.body.toString('utf8'))) return res.status(400).json({ error: 'Ten plik SVG zawiera skrypty – zapisz go bez nich.' });
    const base = original.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
      .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'plik';
    await fs.mkdir(uploadDir(req.params.kind), { recursive: true });
    // Ten sam plik wgrany drugi raz → nie zapisujemy kopii, zwracamy istniejący
    const hash = sha1(req.body);
    const same = (await mediaHashes(req.params.kind)).find((f) => f.size === req.body.length && f.hash === hash);
    if (same) return res.json({ name: same.name, source: 'panel', duplicate: true });
    let name = `${base}.${ext}`, i = 1;
    while (await fs.access(path.join(uploadDir(req.params.kind), name)).then(() => true, () => false)) name = `${base}-${++i}.${ext}`;
    await fs.writeFile(path.join(uploadDir(req.params.kind), name), req.body);
    res.json({ name, source: 'panel' });
  });
  // Usuwanie wielu plików naraz (zaznaczone w panelu)
  a.post('/media/:kind/usun', express.json({ limit: '200kb' }), async (req, res) => {
    if (!MEDIA[req.params.kind]) return res.status(404).json({ error: 'Nieznany rodzaj.' });
    const names = Array.isArray(req.body?.names) ? req.body.names.slice(0, 2000).map((n) => path.basename(String(n))) : [];
    const results = await Promise.allSettled(names.map((n) => fs.unlink(path.join(uploadDir(req.params.kind), n))));
    res.json({ removed: results.filter((r) => r.status === 'fulfilled').length });
  });
  // Usuwa kopie: pliki o identycznej zawartości (zostaje jeden, z najkrótszą nazwą)
  a.post('/media/:kind/duplikaty', async (req, res) => {
    if (!MEDIA[req.params.kind]) return res.status(404).json({ error: 'Nieznany rodzaj.' });
    const files = (await mediaHashes(req.params.kind)).sort((x, y) => x.name.length - y.name.length || x.name.localeCompare(y.name));
    const seen = new Set(), dupes = [];
    for (const f of files) { const k = `${f.size}:${f.hash}`; if (seen.has(k)) dupes.push(f.name); else seen.add(k); }
    await Promise.allSettled(dupes.map((n) => fs.unlink(path.join(uploadDir(req.params.kind), n))));
    res.json({ removed: dupes.length, names: dupes });
  });
  a.delete('/media/:kind/:name', async (req, res) => {
    const dir = MEDIA[req.params.kind];
    if (!dir) return res.status(404).json({ error: 'Nieznany rodzaj.' });
    const name = path.basename(req.params.name);
    try { await fs.unlink(path.join(uploadDir(req.params.kind), name)); res.json({ ok: true }); }
    catch { res.status(404).json({ error: 'Pliki z repozytorium usuwa się w GitHubie, nie w panelu.' }); }
  });

  // ── Gotowe okładki (pełny przód okładki, przypisany do kraju) ───────────────
  // Pliki: <DATA_DIR>/media/gotowe-okladki/, opis: <DATA_DIR>/gotowe-okladki.json
  const readyDir = path.join(dataDir, 'media', 'gotowe-okladki');
  const readyFile = path.join(dataDir, 'gotowe-okladki.json');
  // Okładki zaimportowane z Canvy leżą w repozytorium (assets/gotowe-okladki/okladki.json + podglądy JPG).
  // Panel może je zmienić (wtedy kopia trafia na Volume) albo usunąć (wpis { id, deleted: true } na Volume).
  const seedFile = path.join(assetsDir, 'gotowe-okladki', 'okladki.json');
  const readSeeds = async () => { try { return JSON.parse(await fs.readFile(seedFile, 'utf8')); } catch { return []; } };
  const readReady = async () => {
    let vol = [];
    try { vol = JSON.parse(await fs.readFile(readyFile, 'utf8')); } catch { vol = []; }
    const seen = new Set(vol.map((c) => c.id));
    const seeds = (await readSeeds()).filter((c) => !seen.has(c.id)).map((c, i) => ({ active: true, order: 1000 + i, ...c, _seed: true }));
    return [...vol, ...seeds];
  };
  // Zapis tylko tego, co nie jest niezmienioną okładką z repozytorium
  const writeReady = async (list) => { await fs.mkdir(dataDir, { recursive: true }); await fs.writeFile(readyFile, JSON.stringify(list.filter((c) => !c._seed), null, 1)); };
  // Makiety 3D (scripts/cover_mockups.py): <plik>-3d.webp obok podglądu, jeśli istnieje
  const mockFile = (f) => f && f.replace(/\.[a-z]+$/i, '-3d.webp');
  // ?v=<skrót treści> – po podmianie obrazka (np. nowe makiety) przeglądarki pobierają go od nowa zamiast pokazywać stary z pamięci
  const verCache = new Map();
  const gUrl = (f) => {
    const file = path.join(assetsDir, 'gotowe-okladki', f);
    let v = '';
    try {
      const st = statSync(file), key = `${file}:${st.mtimeMs}:${st.size}`;
      v = verCache.get(key);
      if (!v) { v = crypto.createHash('sha1').update(readFileSync(file)).digest('hex').slice(0, 10); verCache.set(key, v); }
    } catch { /* brak pliku */ }
    return `/assets/gotowe-okladki/${encodeURIComponent(f)}${v ? `?v=${v}` : ''}`;
  };
  const mockups = (c) => {
    const dir = path.join(assetsDir, 'gotowe-okladki');
    const en = mockFile(c.file), pl = mockFile(c.filePl || c.file);
    const out = existsSync(path.join(dir, en || '')) ? { mockup: gUrl(en), mockupPl: gUrl(existsSync(path.join(dir, pl)) ? pl : en) } : {};
    // Makieta na wprost (<plik>-prosto.webp) – do strony „Albumy”
    const fe = en && en.replace('-3d.webp', '-prosto.webp'), fp = pl && pl.replace('-3d.webp', '-prosto.webp');
    if (fe && existsSync(path.join(dir, fe))) Object.assign(out, { flat: gUrl(fe), flatPl: gUrl(existsSync(path.join(dir, fp)) ? fp : fe) });
    return out;
  };
  const pub = (c) => ({ id: c.id, country: c.country, name: c.name, file: c.file, url: gUrl(c.file), urlPl: gUrl(c.filePl || c.file), hasTitle: !!c.hasTitle, bg: c.bg, ...mockups(c), order: c.order || 0, design: c.design || null, geom: c.geom || null, place: c.place || null, collection: c.collection || null, occasion: c.occasion || null });
  r.get('/api/gotowe-okladki', async (req, res) => {
    const kraj = String(req.query.kraj || '').toUpperCase();
    const list = (await readReady()).filter((c) => !c.deleted && c.active !== false && (!kraj || c.country === kraj || c.country === '*')).sort((x, y) => (x.order || 0) - (y.order || 0));
    const lekko = req.query.lekko === '1';
    res.set('Cache-Control', 'no-store').json(list.map((c) => { const o = pub(c); if (lekko) { delete o.design; delete o.geom; } return o; }));
  });
  // ── Strony kierunków dla Google: /album/grecja, /album/barcelona … ─────────
  // Treść renderuje serwer (wyszukiwarki widzą okładki i opis bez JavaScriptu).
  const KRAJE_PL = (() => { try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('./store/kraje.json', import.meta.url)))).map(([k, v]) => [k, v[0]])); } catch { return {}; } })();
  const slugify = (t) => String(t || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const h = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function destinations() {
    const list = (await readReady()).filter((c) => !c.deleted && c.active !== false && c.country !== 'ZZ' && KRAJE_PL[c.country]).sort((x, y) => (x.order || 0) - (y.order || 0));
    const map = new Map();
    for (const c of list) {
      const ck = slugify(KRAJE_PL[c.country]);
      if (!map.has(ck)) map.set(ck, { slug: ck, name: KRAJE_PL[c.country], country: c.country, covers: [], places: new Map() });
      map.get(ck).covers.push(c);
      if (c.place?.pl) {
        const pk = slugify(c.place.pl);
        map.get(ck).places.set(pk, c.place.pl);
        if (pk !== ck) {
          if (!map.has(pk)) map.set(pk, { slug: pk, name: c.place.pl, country: c.country, parent: ck, covers: [], places: new Map() });
          if (map.get(pk).parent) map.get(pk).covers.push(c);
        }
      }
    }
    return map;
  }
  r.get('/album/:slug', async (req, res, next) => {
    const map = await destinations();
    const d = map.get(String(req.params.slug));
    if (!d) return next();
    const pr = await getPrices().catch(() => DEFAULT_PRICES);
    const from = `${String(Math.round((pr.basePLN ?? 139) * 100) / 100).replace('.', ',')} zł`;
    const base = siteUrl() || `https://${req.get('host')}`;
    const n = d.covers.length;
    const nWord = n === 1 ? 'gotowa okładka' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'gotowe okładki' : 'gotowych okładek';
    const parent = d.parent ? map.get(d.parent) : null;
    const cards = d.covers.map((c) => {
      const m = mockups(c);
      const img = m.flatPl || m.flat || gUrl(c.filePl || c.file);
      const label = c.place?.pl || KRAJE_PL[c.country];
      return `<a class="album-card" href="/edytor?kraj=${c.country}&amp;strony=30&amp;okladka=${encodeURIComponent(c.id)}&amp;jezyk=pl"><span class="album-img"><img src="${h(img)}" alt="Okładka albumu ${h(label)}" loading="lazy" decoding="async"></span><strong>${h(label)}</strong></a>`;
    }).join('');
    const places = [...d.places].filter(([k]) => k !== d.slug && map.has(k));
    const title = `${d.name} – album ze zdjęciami z podróży | PatternTo`;
    const desc = `Album ze zdjęciami z podróży: ${d.name}. ${n} ${nWord} z nazwą miejsca i rokiem. Twarda oprawa 21 × 28 cm, od ${from}, darmowa dostawa.`;
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: `Album ze zdjęciami – ${d.name}`, description: desc, brand: { '@type': 'Brand', name: 'PatternTo' }, image: d.covers.slice(0, 3).map((c) => base + gUrl(c.filePl || c.file)), offers: { '@type': 'Offer', priceCurrency: 'PLN', price: String(pr.basePLN ?? 139), availability: 'https://schema.org/InStock', url: `${base}/album/${d.slug}` } };
    res.set('Cache-Control', 'no-cache').type('html').send(`<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/store/img/favicon-32.png" sizes="32x32">
<link rel="icon" href="/store/img/favicon-192.png" sizes="192x192">
<link rel="apple-touch-icon" href="/store/img/apple-touch-icon.png">
<meta name="theme-color" content="#EADFD5">
<title>${h(title)}</title>
<meta name="description" content="${h(desc)}">
<link rel="canonical" href="${h(`${base}/album/${d.slug}`)}">
<meta property="og:title" content="${h(title)}">
<meta property="og:description" content="${h(desc)}">
<meta property="og:image" content="${h(base + gUrl(d.covers[0].filePl || d.covers[0].file))}">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<link rel="stylesheet" href="/store/fonts.css">
<link rel="stylesheet" href="/store/site.css">
</head>
<body class="site-body">
<div class="site">
  <header id="siteHeader"></header>
  <main class="wrap page albums-page dest-page">
    <nav class="dest-crumbs" aria-label="Okruszki"><a href="/albumy">Podróże</a>${parent ? ` › <a href="/album/${h(parent.slug)}">${h(parent.name)}</a>` : ''} › <span>${h(d.name)}</span></nav>
    <p class="dest-kicker">Album ze zdjęciami z podróży</p>
    <h1>${h(d.name)}</h1>
    <p class="lead">Wybierz okładkę, dodaj zdjęcia z wyjazdu i zamów album w twardej oprawie. Napis, kolory i grafikę zmienisz w edytorze.</p>
    <ul class="dest-facts"><li>Twarda oprawa 21 × 28 cm</li><li>Od 30 do 100 stron</li><li>Od ${h(from)}, dostawa gratis</li><li>Zwykle 5–7 dni roboczych</li></ul>
    ${places.length ? `<p class="dest-places"><span>Miasta i regiony:</span> ${places.map(([k, v]) => `<a class="chip" href="/album/${h(k)}">${h(v)}</a>`).join(' ')}</p>` : ''}
    <h2 class="dest-h2">${n} ${nWord}</h2>
    <div class="albums-grid">${cards}</div>
    <p class="dest-more">Nie ma tu Twojego miejsca? <a href="/albumy">Zobacz wszystkie okładki</a> albo zrób okładkę od zera.</p>
  </main>
  <footer id="siteFooter"></footer>
</div>
<script src="/store/kraje.js"></script>
<script src="/store/common.js"></script>
</body>
</html>`);
  });
  r.get('/sitemap.xml', async (req, res) => {
    const base = (process.env.PUBLIC_BASE_URL || `https://${req.get('host')}`).replace(/\/$/, '');
    const pages = ['/', '/albumy', '/kolekcje', '/swieta-i-okazje', '/jak-to-dziala', '/o-nas', '/faq', '/kontakt', '/dostawa', '/regulamin', '/polityka-prywatnosci', '/zwroty-i-reklamacje'];
    const dest = [...(await destinations()).keys()].map((k) => `/album/${k}`);
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...pages, ...dest].map((u) => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`);
  });
  r.get('/api/kierunki', async (_req, res) => {
    const map = await destinations();
    res.json([...map.values()].map((d) => ({ slug: d.slug, name: d.name, n: d.covers.length, parent: d.parent || null })));
  });
  a.get('/gotowe-okladki', async (_req, res) => res.json((await readReady()).filter((c) => !c.deleted).map((c) => ({ ...pub(c), active: c.active !== false }))));
  a.post('/gotowe-okladki', express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
    const country = String(req.query.kraj || '').toUpperCase();
    const name = clean(req.query.nazwa, 80);
    const bg = /^#[0-9a-f]{6}$/i.test(req.query.tlo || '') ? req.query.tlo : '#EADFD5';
    const original = decodeURIComponent(req.get('X-File-Name') || '');
    const ext = (original.match(/\.(png|jpe?g|webp)$/i) || [])[1]?.toLowerCase();
    if (!/^[A-Z]{2}$/.test(country)) return res.status(400).json({ error: 'Wybierz kraj.' });
    if (!ext || !req.body?.length) return res.status(400).json({ error: 'Dozwolone pliki: PNG, JPG, WEBP (do 25 MB).' });
    const id = crypto.randomUUID().slice(0, 8);
    const file = `${country}-${id}.${ext === 'jpeg' ? 'jpg' : ext}`;
    await fs.mkdir(readyDir, { recursive: true });
    await fs.writeFile(path.join(readyDir, file), req.body);
    const list = await readReady();
    const item = { id, country, name: name || `Okładka ${list.filter((c) => c.country === country).length + 1}`, file, hasTitle: req.query.maNazwe === '1', bg, active: true, order: list.length, created_at: new Date().toISOString() };
    list.push(item);
    await writeReady(list);
    res.json(pub(item));
  });
  // Gotowy projekt z edytora: cały stan okładki (każdy element do edycji) + podgląd przodu (JPG)
  a.post('/gotowe-okladki/projekt', express.json({ limit: '15mb' }), async (req, res) => {
    const b = req.body || {};
    const country = String(b.country || '').toUpperCase();
    if (!/^([A-Z]{2}|\*)$/.test(country)) return res.status(400).json({ error: 'Wybierz kraj.' });
    const m = String(b.preview || '').match(/^data:image\/(jpeg|png);base64,(.+)$/);
    if (!m) return res.status(400).json({ error: 'Brak podglądu okładki.' });
    const d = b.design;
    if (!d || typeof d !== 'object' || !Array.isArray(d.elements) || d.elements.length > 200) return res.status(400).json({ error: 'Nieprawidłowy projekt okładki.' });
    const geom = b.geom && Number.isFinite(b.geom.back) && Number.isFinite(b.geom.sp) ? { back: b.geom.back, sp: b.geom.sp } : null;
    const id = crypto.randomUUID().slice(0, 8);
    const file = `${country === '*' ? 'ALL' : country}-${id}.${m[1] === 'png' ? 'png' : 'jpg'}`;
    await fs.mkdir(readyDir, { recursive: true });
    await fs.writeFile(path.join(readyDir, file), Buffer.from(m[2], 'base64'));
    const list = await readReady();
    const bg = /^#[0-9a-f]{6}$/i.test(b.bg || '') ? b.bg : '#EADFD5';
    const item = { id, country, name: clean(b.name, 80) || `Okładka ${list.filter((c) => c.country === country).length + 1}`, file, hasTitle: b.hasTitle !== false, bg, design: d, geom, active: true, order: list.length, created_at: new Date().toISOString() };
    list.push(item);
    await writeReady(list);
    res.json(pub(item));
  });
  a.patch('/gotowe-okladki/:id', express.json(), async (req, res) => {
    const list = await readReady();
    const c = list.find((x) => x.id === req.params.id);
    if (!c || c.deleted) return res.status(404).json({ error: 'Nie znaleziono.' });
    delete c._seed;
    const b = req.body || {};
    if (typeof b.name === 'string') c.name = clean(b.name, 80) || c.name;
    if (typeof b.hasTitle === 'boolean') c.hasTitle = b.hasTitle;
    if (typeof b.active === 'boolean') c.active = b.active;
    if (/^#[0-9a-f]{6}$/i.test(b.bg || '')) c.bg = b.bg;
    if (/^([A-Z]{2}|\*)$/.test(b.country || '')) c.country = b.country;
    await writeReady(list);
    res.json(pub(c));
  });
  a.delete('/gotowe-okladki/:id', async (req, res) => {
    const list = await readReady();
    const c = list.find((x) => x.id === req.params.id && !x.deleted);
    if (!c) return res.status(404).json({ error: 'Nie znaleziono.' });
    const seeded = (await readSeeds()).some((x) => x.id === c.id);
    if (!seeded) await fs.unlink(path.join(readyDir, path.basename(c.file))).catch(() => {});
    await writeReady([...list.filter((x) => x.id !== c.id), ...(seeded ? [{ id: c.id, deleted: true }] : [])]);
    res.json({ ok: true });
  });

  r.use('/api/admin', a);
  return r;
}

// Ścieżki do wgranych plików (żeby /assets/wzory/… znajdowało też pliki z panelu)
export const mediaUploadDir = (dataDir, dir) => path.join(dataDir, 'media', dir);

// Dla modułu płatności (checkout.js)
export const getAdminClient = () => admin;
export { requireAdmin };
export { getPrices };
