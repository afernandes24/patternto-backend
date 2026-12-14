// growth/index.js – trasy: statystyki, newsletter, maile automatyczne, ewidencja, kody QR, limit kwartalny.
import path from 'path';
import express from 'express';
import QRCode from 'qrcode';
import { requireAdmin } from '../shop-api.js';
import { sendEmail } from '../mailer.js';
import {
  db, siteUrl, isEmail, getSetting, setSetting, personalCode, getUsage, LIMITS, marketingAllowance, QUARTER_LIMIT_GROSZE, quarterStart, PAID, getAdmins, isAdminOrder, COUNTRIES_PL,
} from './core.js';
import { recordView, getStats, getLive } from './stats.js';
import {
  CONSENT_TEXT, subscribe, confirm, unsubscribe, welcomeMail, getSubscribers, getWeeklySettings, weekKey, weeklyDest, weeklyPromo, weeklyHtml, sendWeekly,
  getFollowupSettings, getFollowupQueue, followupHtml, sendFollowups, startMailScheduler, dayName,
} from './mails.js';
import { reviewsApi } from './reviews.js';
import { getLedgerMonth, listLedgerMonths, getQuarterNet, ledgerCsv, isMonth, currentMonth, monthLabel } from './ledger.js';

function limiter(max, windowMs) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = (req.get('cf-connecting-ip') || req.get('X-Forwarded-For') || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (list.length >= max) return res.status(429).json({ error: 'Za dużo prób. Spróbuj za kilka minut.' });
    list.push(now); hits.set(ip, list); next();
  };
}
const notReady = (res) => res.status(503).json({ error: 'Baza danych nie jest podłączona.' });
const sqlHint = (err) => (/does not exist|schema cache|column/.test(String(err?.message || err)) ? 'Uruchom w Supabase plik supabase/statystyki-newsletter.sql.' : String(err?.message || err));

export function growthApi({ storeDir, dataDir }) {
  const r = express.Router();
  startMailScheduler(dataDir);

  // ── Publiczne ──────────────────────────────────────────────────────────────
  // Licznik wejść (sendBeacon wysyła text/plain)
  r.post('/api/stat', express.text({ type: () => true, limit: '4kb' }), (req, res) => {
    res.status(204).end();
    let body = null;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body.slice(0, 2000)) : req.body; } catch { return; }
    recordView(req, body).catch((e) => console.error('[stat]', e.message));
  });

  r.post('/api/newsletter', express.json({ limit: '4kb' }), limiter(6, 15 * 60 * 1000), async (req, res) => {
    if (!db()) return notReady(res);
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // pułapka na boty
    const email = String(b.email || '').trim().toLowerCase().slice(0, 200);
    if (!isEmail(email)) return res.status(400).json({ error: 'Wpisz poprawny adres e-mail.' });
    if (!b.zgoda) return res.status(400).json({ error: 'Zaznacz zgodę na newsletter.' });
    try {
      const r2 = await subscribe(email, String(b.zrodlo || '').slice(0, 40) || null);
      res.json(r2.already ? { ok: true, already: true } : { ok: true });
    } catch (e) { console.error('[newsletter]', e.message); res.status(500).json({ error: 'Nie udało się zapisać. Spróbuj ponownie za chwilę.' }); }
  });
  r.get('/api/newsletter/zgoda', async (_req, res) => { const s = await getSetting('newsletter', { welcomePercent: 20 }).catch(() => ({ welcomePercent: 20 })); res.set('Cache-Control', 'public, max-age=300').json({ text: CONSENT_TEXT, percent: s.welcomePercent || 20 }); });
  r.post('/api/newsletter/potwierdz', express.json({ limit: '2kb' }), limiter(20, 15 * 60 * 1000), async (req, res) => {
    if (!db()) return notReady(res);
    try {
      const out = await confirm(req.body?.token);
      if (!out) return res.status(404).json({ error: 'Link jest nieprawidłowy albo niepełny.' });
      res.json(out);
    } catch (e) { console.error('[newsletter potwierdz]', e.message); res.status(500).json({ error: 'Coś poszło nie tak. Spróbuj za chwilę.' }); }
  });
  r.post('/api/newsletter/wypisz', express.json({ limit: '2kb' }), limiter(20, 15 * 60 * 1000), async (req, res) => {
    if (!db()) return notReady(res);
    res.json({ ok: await unsubscribe(req.body?.token) });
  });
  r.get(['/newsletter/potwierdz', '/newsletter/wypisz'], (_req, res) => res.sendFile(path.join(storeDir, 'newsletter.html')));

  // Kody QR: /qr/<kod> → cel (licznik skanów)
  r.get('/qr/:code', async (req, res) => {
    const code = String(req.params.code || '').toLowerCase();
    const a = db();
    if (!a || !/^[a-z0-9-]{2,40}$/.test(code)) return res.redirect(302, '/');
    const { data } = await a.from('qr_codes').select('target, scans').eq('code', code).maybeSingle();
    if (!data) return res.redirect(302, '/');
    a.from('qr_codes').update({ scans: (data.scans || 0) + 1, last_scan_at: new Date().toISOString() }).eq('code', code).then(() => {}, () => {});
    const t = String(data.target);
    const sep = t.includes('?') ? '&' : '?';
    const dest = t.startsWith('/') && !t.includes('utm_') ? `${t}${sep}utm_source=qr&utm_medium=print&utm_campaign=${code}` : t;
    res.redirect(302, dest.startsWith('/') || /^https:\/\//.test(dest) ? dest : '/');
  });

  // ── Panel admina ───────────────────────────────────────────────────────────
  const a = express.Router();
  a.use(requireAdmin);
  a.use(express.json({ limit: '50kb' }));
  const fail = (res, e) => { console.error('[admin growth]', e?.message || e); res.status(500).json({ error: sqlHint(e) }); };

  a.get('/statystyki', async (req, res) => {
    const days = [1, 7, 30, 90, 365].includes(Number(req.query.dni)) ? Number(req.query.dni) : 30;
    try { res.json(await getStats(days)); } catch (e) { fail(res, e); }
  });
  a.get('/na-zywo', async (_req, res) => { try { res.json(await getLive()); } catch (e) { fail(res, e); } });

  // Limit działalności nierejestrowanej: ten sklep + inne działalności (np. Akta) wpisane ręcznie
  a.get('/limit', async (_req, res) => {
    try {
      let q = await getQuarterNet();
      if (!q.ready) {
        const { data } = await db().from('orders').select('total_grosze, status, user_id, email, updated_at, created_at').in('status', PAID).gte('created_at', `${quarterStart()}T00:00:00`).limit(5000);
        const admins = await getAdmins();
        q = { ready: false, net: (data || []).filter((o) => !isAdminOrder(o, admins) && o.status !== 'zwrocone').reduce((s, o) => s + o.total_grosze, 0) };
      }
      const s = await getSetting('limit', { otherGrosze: 0, otherQuarter: '' });
      const other = s.otherQuarter === quarterStart() ? Number(s.otherGrosze) || 0 : 0;
      res.json({ ledgerReady: q.ready, shopGrosze: q.net, otherGrosze: other, limitGrosze: QUARTER_LIMIT_GROSZE, quarterStart: quarterStart() });
    } catch (e) { fail(res, e); }
  });
  a.put('/limit', async (req, res) => {
    const g = Math.max(0, Math.round(Number(String(req.body?.otherPLN ?? '0').replace(',', '.')) * 100) || 0);
    try { await setSetting('limit', { otherGrosze: g, otherQuarter: quarterStart() }); res.json({ ok: true }); } catch (e) { fail(res, e); }
  });

  // Ewidencja sprzedaży
  a.get('/ewidencja', async (req, res) => {
    const month = isMonth(req.query.m) ? req.query.m : currentMonth();
    try {
      const [ledger, months, quarter] = await Promise.all([getLedgerMonth(month), listLedgerMonths(), getQuarterNet()]);
      res.json({ ledger, months: months.map((m) => ({ m, label: monthLabel(m) })), quarterGrosze: quarter.net, limitGrosze: QUARTER_LIMIT_GROSZE, label: monthLabel(month) });
    } catch (e) { fail(res, e); }
  });
  a.get('/ewidencja/eksport', async (req, res) => {
    const month = isMonth(req.query.m) ? req.query.m : currentMonth();
    try {
      const csv = ledgerCsv(await getLedgerMonth(month));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="ewidencja-patternto-${month}.csv"`, 'Cache-Control': 'no-store' }).send(csv);
    } catch (e) { fail(res, e); }
  });

  // Newsletter: lista i eksport
  a.get('/newsletter', async (_req, res) => {
    const { data, error } = await db().from('newsletter_subscribers').select('email, status, created_at, confirmed_at, source').order('created_at', { ascending: false }).limit(1000);
    if (error) return fail(res, error);
    const count = (s) => (data || []).filter((r) => r.status === s).length;
    res.json({ rows: data || [], confirmed: count('confirmed'), pending: count('pending'), unsubscribed: count('unsubscribed') });
  });
  a.get('/newsletter/eksport', async (_req, res) => {
    const { data, error } = await db().from('newsletter_subscribers').select('email, confirmed_at, token').eq('status', 'confirmed').order('confirmed_at');
    if (error) return fail(res, error);
    const csv = ['email,confirmed_at,unsubscribe_url'].concat((data || []).map((x) => `${x.email},${x.confirmed_at ?? ''},${siteUrl()}/newsletter/wypisz?token=${x.token}`)).join('\n');
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="newsletter-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' }).send(csv);
  });

  // Maile: stan, ustawienia, wysyłki
  a.get('/maile-auto', async (_req, res) => {
    try {
      const [usage, allowance, weekly, follow, nl, subs, sends] = await Promise.all([
        getUsage(), marketingAllowance(), getWeeklySettings(), getFollowupSettings(), getSetting('newsletter', { welcomePercent: 20, welcomeDays: 30 }), getSubscribers(true),
        db().from('newsletter_sends').select('campaign, email, sent_at').order('sent_at', { ascending: false }).limit(300),
      ]);
      const week = weekKey();
      const info = await weeklyDest(week, dataDir);
      const queue = await getFollowupQueue(follow.days);
      res.json({
        usage, limits: { daily: LIMITS.daily, monthly: LIMITS.monthly, perHour: LIMITS.perHour, reserve: LIMITS.reserve }, allowance,
        weekly: { ...weekly, week, dest: info.dest, destName: COUNTRIES_PL[info.dest], covers: info.covers.length, sentThisWeek: (sends.data || []).filter((x) => x.campaign === week).length, dayName: dayName(weekly.dow) },
        followup: { ...follow, ready: queue.ready && follow.ready, pending: queue.pending.map((o) => ({ number: o.number, email: o.email, status: o.status, paid_at: o.paid_at, items: (o.items || []).map((i) => `${COUNTRIES_PL[i.dest] || i.dest} ${i.pages} str.`) })), sent: queue.sent.map((o) => ({ number: o.number, email: o.email, at: o.followup_sent_at })) },
        newsletter: nl, subscribers: subs.length,
        sends: sends.error ? [] : sends.data, sendsReady: !sends.error,
      });
    } catch (e) { fail(res, e); }
  });
  const intIn = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  a.put('/maile-auto/tydzien', async (req, res) => {
    const b = req.body || {};
    const v = { auto: Boolean(b.auto), dow: intIn(b.dow, 1, 7, 4), hour: intIn(b.hour, 0, 23, 18), kind: b.kind === 'percent' ? 'percent' : 'second', percent: intIn(b.percent, 5, 90, 20), min: intIn(b.min, 1, 6, 2), code: String(b.code || '').trim().toUpperCase().slice(0, 40) };
    try { await setSetting('weekly', v); res.json({ ok: true, settings: v }); } catch (e) { fail(res, e); }
  });
  a.put('/maile-auto/po-zakupie', async (req, res) => {
    const b = req.body || {};
    const v = { auto: Boolean(b.auto), days: intIn(b.days, 0, 60, 7), code: String(b.code || '').trim().toUpperCase().slice(0, 40) };
    try { await setSetting('followup', v); res.json({ ok: true, settings: v }); } catch (e) { fail(res, e); }
  });
  a.put('/maile-auto/powitalny', async (req, res) => {
    const b = req.body || {};
    const v = { welcomePercent: intIn(b.welcomePercent, 5, 100, 20), welcomeDays: intIn(b.welcomeDays, 3, 365, 30) };
    try { await setSetting('newsletter', v); res.json({ ok: true, settings: v }); } catch (e) { fail(res, e); }
  });

  // Podgląd i próbne wysyłki (na adres admina)
  const fakeSub = (email) => ({ email, token: '00000000-0000-0000-0000-000000000000' });
  async function previewMail(typ, email) {
    if (typ === 'tydzien') {
      const key = weekKey();
      const s = await getWeeklySettings();
      return weeklyHtml(fakeSub(email), key, await weeklyDest(key, dataDir), await weeklyPromo(key, s, false));
    }
    if (typ === 'zakup') {
      const s = await getFollowupSettings();
      const { data } = await db().from('orders').select('number, full_name, items, email').in('status', PAID).order('created_at', { ascending: false }).limit(1);
      const o = data?.[0] || { number: 1001, full_name: 'Ola Nowak', items: [{ dest: 'IT', pages: 40 }], email };
      return followupHtml(o, s, fakeSub(email).token);
    }
    // seria powitalna (1 = po potwierdzeniu, 2 = przypomnienie) – podgląd bez tworzenia kodu
    const nl = await getSetting('newsletter', { welcomePercent: 20, welcomeDays: 30 });
    const w = { code: personalCode('DRUGI', email), percent: nl.welcomePercent, until: new Date(Date.now() + nl.welcomeDays * 864e5) };
    return welcomeMail(typ === 'przypomnienie' ? 2 : 1, fakeSub(email), w);
  }
  a.get('/maile-auto/podglad', async (req, res) => {
    try { const m = await previewMail(String(req.query.typ || 'tydzien'), req.adminUser.email); res.json(m || { subject: '', html: '' }); } catch (e) { fail(res, e); }
  });
  a.post('/maile-auto/test', async (req, res) => {
    try {
      const m = await previewMail(String(req.body?.typ || 'tydzien'), req.adminUser.email);
      if (!m) return res.status(400).json({ error: 'Nie da się przygotować tego maila.' });
      const ok = await sendEmail(req.adminUser.email, `[TEST] ${m.subject}`, m.html, undefined, 'system');
      res.json(ok ? { ok: true, message: `Wysłano próbny mail na ${req.adminUser.email}.` } : { ok: false, error: 'Nie udało się wysłać – sprawdź RESEND_API_KEY i EMAIL_FROM.' });
    } catch (e) { fail(res, e); }
  });
  a.post('/maile-auto/tydzien/teraz', async (_req, res) => {
    try {
      const r2 = await sendWeekly({ key: weekKey(), settings: await getWeeklySettings(), limit: 200, dataDir });
      if (!r2.ready) return res.status(400).json({ error: sqlHint('does not exist') });
      res.json({ ok: true, message: r2.sent || r2.failed ? `Wysłano: ${r2.sent}${r2.failed ? `, nie udało się: ${r2.failed}` : ''}${r2.left ? `. Pozostało ${r2.left} – pójdą same, gdy pozwoli limit maili.` : '.'}` : 'Wszyscy subskrybenci dostali już newsletter z tego tygodnia (albo limit maili na tę godzinę jest wyczerpany).' });
    } catch (e) { fail(res, e); }
  });
  a.post('/maile-auto/po-zakupie/teraz', async (req, res) => {
    try {
      const r2 = await sendFollowups({ settings: await getFollowupSettings(), limit: 100, minDays: intIn(req.body?.minDays, 0, 60, 0) });
      res.json({ ok: true, message: r2.sent ? `Wysłano maile po zakupie: ${r2.sent}.${r2.left ? ` Pozostało: ${r2.left}.` : ''}` : 'Nikt nie czeka na maila (albo limit maili na tę godzinę jest wyczerpany).' });
    } catch (e) { fail(res, e); }
  });

  // Kody QR
  a.get('/qr', async (_req, res) => {
    const { data, error } = await db().from('qr_codes').select('code, label, target, scans, last_scan_at, created_at').order('code');
    if (error) return fail(res, error);
    res.json({ codes: data || [], base: siteUrl() });
  });
  a.put('/qr/:code', async (req, res) => {
    const code = String(req.params.code || '').toLowerCase();
    const target = String(req.body?.target || '').trim().slice(0, 500);
    if (!/^[a-z0-9-]{2,40}$/.test(code)) return res.status(400).json({ error: 'Kod: 2–40 znaków, małe litery, cyfry i myślnik.' });
    if (!(target.startsWith('/') || /^https:\/\//.test(target))) return res.status(400).json({ error: 'Cel musi zaczynać się od / (strona sklepu) albo https://' });
    const { error } = await db().from('qr_codes').upsert({ code, target, label: String(req.body?.label || '').slice(0, 120) }, { onConflict: 'code' });
    if (error) return fail(res, error);
    res.json({ ok: true });
  });
  a.delete('/qr/:code', async (req, res) => {
    const { error } = await db().from('qr_codes').delete().eq('code', String(req.params.code).toLowerCase());
    if (error) return fail(res, error);
    res.json({ ok: true });
  });
  a.get('/qr/:code/obraz', async (req, res) => {
    const code = String(req.params.code).toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(code)) return res.status(400).end();
    const url = `${siteUrl()}/qr/${code}`;
    const opts = { margin: 2, color: { dark: '#45332E', light: '#FFFFFF' }, errorCorrectionLevel: 'M' };
    if (req.query.format === 'svg') {
      res.set({ 'Content-Type': 'image/svg+xml', 'Content-Disposition': `attachment; filename="qr-${code}.svg"` }).send(await QRCode.toString(url, { ...opts, type: 'svg' }));
    } else {
      res.set({ 'Content-Type': 'image/png', 'Content-Disposition': `attachment; filename="qr-${code}.png"` }).send(await QRCode.toBuffer(url, { ...opts, width: 1200 }));
    }
  });

  r.use('/api/admin', a);
  r.use(reviewsApi({ storeDir, dataDir }));
  return r;
}
