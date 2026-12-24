// checkout.js – płatności Stripe (jak w Akta Detektywa) i zamówienia.
//
// Zmienne w Railway:
//   STRIPE_SECRET_KEY      – klucz tajny (sk_test_… do testów, sk_live_… na produkcji)
//   STRIPE_WEBHOOK_SECRET  – whsec_… z Stripe → Developers → Webhooks
//
// Przebieg: koszyk → POST /api/zamowienie (zamówienie „nowe” + Stripe Checkout) →
// klient płaci → webhook / powrót na /zamowienie/dziekujemy → zamówienie „oplacone”,
// PDF-y kopiowane do /data/zamowienia, mail do klienta, powiadomienie (mail + Telegram).
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import express from 'express';
import Stripe from 'stripe';
import { getAdminClient, getPrices } from './shop-api.js';
import { notifyOwner, emailOrderConfirmation } from './mailer.js';
import { checkFileToken } from './sign.js';
import { gelatoEnabled, sendOrderToGelato, handleGelatoEvent } from './gelato.js';
import { codeDiscount, codeValid, collectionDiscount } from './growth/core.js';
import { channelOf, parseTouch, geoFromReq, visitorHash } from './growth/stats.js';
import { recordLedger } from './growth/ledger.js';

// Kraje albumów: baza świata ze store/kraje.json (nazwa PL)
import { readFileSync } from 'fs';
const COUNTRIES_PL = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('./store/kraje.json', import.meta.url)))).map(([k, v]) => [k, v[0]]));
COUNTRIES_PL.ZZ = 'Święta i okazje';   // okładki okolicznościowe (bez kraju)
// Kraje dostawy (Gelato drukuje i wysyła w całej UE i kilku krajach obok)
const SHIP_TO = ['PL', 'DE', 'CZ', 'SK', 'AT', 'LT', 'LV', 'EE', 'FR', 'IT', 'ES', 'PT', 'NL', 'BE', 'LU', 'IE', 'DK', 'SE', 'FI', 'HU', 'RO', 'BG', 'HR', 'SI', 'GR', 'CY', 'MT', 'NO', 'CH', 'GB'];
const MIN_PAGES = 30, MAX_PAGES = 100, MAX_ITEMS = 10;

let stripe = null;
const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  stripe = stripe || new Stripe(process.env.STRIPE_SECRET_KEY, process.env.STRIPE_API_HOST ? { host: process.env.STRIPE_API_HOST, port: Number(process.env.STRIPE_API_PORT || 80), protocol: 'http' } : undefined); // STRIPE_API_HOST tylko do testów lokalnych
  return stripe;
};
const siteUrl = (req) => (process.env.PUBLIC_SITE_URL || process.env.PUBLIC_BASE_URL || `https://${req.get('host')}`).replace(/\/$/, '');
const grosze = (pln) => Math.round(Number(pln) * 100);
const priceGrosze = (p, pages) => grosze(p.basePLN + ((pages - MIN_PAGES) / 2) * p.perTwoPagesPLN);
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

// Liczy strony w PDF-ie: środek albumu (216×286 mm ≈ 612×811 pt) i okładka (szersza)
async function inspectPdf(file) {
  const txt = (await fs.readFile(file)).toString('latin1');
  const boxes = [...txt.matchAll(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  return { inner: boxes.filter(([w]) => w < 700).length, covers: boxes.filter(([w]) => w >= 700).length };
}

// Kolekcja gotowej okładki (pole „collection” w okladki.json) – po id okładki, nie z przeglądarki
const COLLECTION_NAMES = { tidal: 'Tidal', lemo: 'Lemonade', viva: 'Viva España', drinks: 'Drinks', winter: 'Frost & Peaks', greek: 'Greek Islands' };
let seedCols = { at: 0, map: new Map() };
async function collectionOf(readyId) {
  if (!readyId) return null;
  const file = new URL('./assets/gotowe-okladki/okladki.json', import.meta.url);
  try {
    const st = await fs.stat(file);
    if (st.mtimeMs !== seedCols.at) seedCols = { at: st.mtimeMs, map: new Map(JSON.parse(await fs.readFile(file, 'utf8')).filter((c) => c.collection).map((c) => [c.id, c.collection])) };
  } catch { return null; }
  return seedCols.map.get(readyId) || null;
}

export function checkoutApi({ pdfDir, dataDir }) {
  const r = express.Router();
  const ordersDir = path.join(dataDir, 'zamowienia');

  // ── 1. Utworzenie zamówienia i przekierowanie do Stripe ─────────────────────
  r.post('/api/zamowienie', express.json({ limit: '50kb' }), limiter(10, 10 * 60 * 1000), async (req, res) => {
    const admin = getAdminClient();
    const st = getStripe();
    if (!admin || !st) return res.status(503).json({ error: 'Płatności nie są jeszcze włączone. Spróbuj później.' });
    const b = req.body || {};
    if (!b.zgodaRegulamin || !b.zgodaPersonalizacja) return res.status(400).json({ error: 'Zaakceptuj regulamin i informację o produkcie personalizowanym.' });
    const raw = Array.isArray(b.items) ? b.items.slice(0, MAX_ITEMS) : [];
    if (!raw.length) return res.status(400).json({ error: 'Koszyk jest pusty.' });

    // Użytkownik zalogowany (opcjonalnie) – zamówienie pojawi się na jego koncie
    let user = null;
    const tok = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (tok) { try { const { data } = await admin.auth.getUser(tok); user = data?.user || null; } catch { /* gość */ } }

    const prices = await getPrices();
    const items = [];
    for (const it of raw) {
      const dest = String(it.dest || '').toUpperCase();
      const pages = parseInt(it.pages, 10);
      const pdfFile = path.basename(String(it.pdfFile || ''));
      if (!COUNTRIES_PL[dest] || !Number.isInteger(pages) || pages < MIN_PAGES || pages > MAX_PAGES || pages % 2) return res.status(400).json({ error: 'Nieprawidłowy album w koszyku. Dodaj go ponownie z edytora.' });
      if (!/^album_[\w-]+\.pdf$/.test(pdfFile)) return res.status(400).json({ error: `Album ${COUNTRIES_PL[dest]} trzeba dodać do koszyka jeszcze raz – kliknij „Edytuj projekt”, potem „Dodaj do koszyka”.` });
      let info;
      try { info = await inspectPdf(path.join(pdfDir, pdfFile)); } catch { return res.status(400).json({ error: `Plik albumu ${COUNTRIES_PL[dest]} wygasł. Otwórz projekt w edytorze i dodaj go do koszyka jeszcze raz.` }); }
      if (info.covers !== 1 || info.inner < pages || info.inner > pages + 4) return res.status(400).json({ error: `Album ${COUNTRIES_PL[dest]} nie zgadza się z liczbą stron. Dodaj go do koszyka jeszcze raz z edytora.` });
      const hasThumb = await fs.access(path.join(pdfDir, pdfFile.replace(/\.pdf$/, '.jpg'))).then(() => true, () => false);
      const collection = await collectionOf(String(it.readyId || '').slice(0, 80));
      items.push({ albumId: String(it.albumId || '').slice(0, 64), dest, pages, thumb_jpg: hasThumb, ...(collection ? { collection } : {}), year: String(it.year || '').slice(0, 9), title: `Album ${dest === 'ZZ' && it.title ? String(it.title).slice(0, 60) : COUNTRIES_PL[dest]}${it.year ? ` ${String(it.year).slice(0, 9)}` : ''}`, pdfFile, price_grosze: priceGrosze(prices, pages) });
    }

    // Kod rabatowy – liczony na serwerze
    let discount = null, discountGrosze = 0;
    const subtotal = items.reduce((a, i) => a + i.price_grosze, 0);
    const code = String(b.code || '').trim().toUpperCase().slice(0, 40);
    if (code) {
      const { data } = await admin.from('discount_codes').select('*').eq('code', code).maybeSingle();
      if (!codeValid(data)) return res.status(400).json({ error: 'Kod rabatowy jest nieprawidłowy albo wygasł.' });
      const d = codeDiscount(data, items.map((i) => i.price_grosze));
      if (d.error) return res.status(400).json({ error: d.error });
      discount = data;
      discountGrosze = d.amount;
    }
    // Rabat za kolekcję liczy się sam; z kodem się nie sumuje – zostaje korzystniejszy dla klienta
    const col = collectionDiscount(items);
    let colLabel = '';
    if (col.amount > discountGrosze) {
      discount = null; discountGrosze = Math.min(col.amount, subtotal - items.length * 100);
      colLabel = col.groups.map((g) => `kolekcja ${COLLECTION_NAMES[g.collection] || g.collection} −${g.percent}%`).join(', ');
    }
    // Rabat rozkładamy proporcjonalnie na albumy (Stripe dostaje już obniżone ceny)
    // (rabat za kolekcję – tylko na albumy z tej kolekcji, każdy o swój procent)
    if (colLabel) {
      const pct = Object.fromEntries(col.groups.map((g) => [g.collection, g.percent]));
      items.forEach((it) => { it.paid_grosze = it.price_grosze - (pct[it.collection] ? Math.round((it.price_grosze * pct[it.collection]) / 100) : 0); });
    } else {
      let left = discountGrosze;
      items.forEach((it, i) => {
        const cut = i === items.length - 1 ? left : Math.round(discountGrosze * it.price_grosze / subtotal);
        it.paid_grosze = it.price_grosze - cut;
        left -= cut;
      });
    }
    const shippingGrosze = grosze(prices.shippingPLN || 0);
    const total = items.reduce((a, i) => a + i.paid_grosze, 0) + shippingGrosze;

    // Skąd przyszedł kupujący (pierwsze wejście w tej karcie) i przybliżona lokalizacja – do statystyk
    const touch = parseTouch(b.touch);
    const geo = geoFromReq(req);
    const extra = {
      visitor: visitorHash(req), src_channel: channelOf(touch), src_source: touch?.s || touch?.ref || null, src_medium: touch?.m || null,
      src_campaign: touch?.c || null, src_content: touch?.ct || null, src_landing: touch?.lp || null,
      geo_country: geo.country, geo_region: geo.region, geo_city: geo.city, geo_lat: geo.lat, geo_lon: geo.lon,
    };
    const base = {
      user_id: user?.id || null,
      email: user?.email || (isEmail(String(b.email || '')) ? b.email : 'nieznany@patternto.pl'),
      items, total_grosze: total, discount_code: discount?.code || (colLabel ? `KOLEKCJA` : null), status: 'nowe',
      shipping: { price_grosze: shippingGrosze },
    };
    let { data: order, error } = await admin.from('orders').insert({ ...base, ...extra }).select('*').single();
    if (error && /column|schema cache/.test(error.message || '')) ({ data: order, error } = await admin.from('orders').insert(base).select('*').single()); // bez supabase/statystyki-newsletter.sql
    if (error) { console.error('[zamowienie]', error.message); return res.status(500).json({ error: 'Nie udało się utworzyć zamówienia. Spróbuj ponownie.' }); }

    try {
      const base = siteUrl(req);
      const session = await st.checkout.sessions.create({
        mode: 'payment',
        locale: 'pl',
        client_reference_id: order.id,
        metadata: { order_id: order.id },
        payment_intent_data: { metadata: { order_id: order.id } },
        ...(user?.email ? { customer_email: user.email } : {}),
        line_items: items.map((it) => ({
          quantity: 1,
          price_data: { currency: 'pln', unit_amount: it.paid_grosze, product_data: { name: `${it.title}, ${it.pages} stron`, ...(it.thumb_jpg && /^https:/.test(base) ? { images: [`${base}/files/${it.pdfFile.replace(/\.pdf$/, '.jpg')}`] } : {}), description: `Album w twardej oprawie 21 × 28 cm${discount ? ` · rabat ${discount.code}` : colLabel ? ` · rabat: ${colLabel}` : ''}` } },
        })),
        shipping_address_collection: { allowed_countries: SHIP_TO },
        shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', display_name: 'Dostawa kurierem', fixed_amount: { amount: shippingGrosze, currency: 'pln' } } }],
        phone_number_collection: { enabled: true },
        custom_text: { submit: { message: 'Album jest produktem personalizowanym, wykonanym według Twojego projektu – nie przysługuje prawo odstąpienia od umowy (art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta). Reklamacje wad przyjmujemy zgodnie z regulaminem.' } },
        success_url: `${base}/zamowienie/dziekujemy?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/koszyk?anulowano=1`,
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      });
      await admin.from('orders').update({ stripe_session_id: session.id }).eq('id', order.id);
      res.json({ url: session.url });
    } catch (err) {
      console.error('[stripe]', err.message);
      await admin.from('orders').update({ status: 'anulowane', admin_note: `Błąd Stripe: ${err.message}`.slice(0, 500) }).eq('id', order.id);
      res.status(502).json({ error: 'Nie udało się połączyć z płatnościami. Spróbuj ponownie za chwilę.' });
    }
  });

  // ── 2. Opłacenie: wspólne dla webhooka i powrotu ze Stripe (działa tylko raz) ─
  async function fulfill(session) {
    const admin = getAdminClient();
    const orderId = session.metadata?.order_id || session.client_reference_id;
    if (!admin || !orderId || session.payment_status !== 'paid') return null;
    const sd = session.collected_information?.shipping_details || session.shipping_details || {};
    const cd = session.customer_details || {};
    const shipping = {
      name: sd.name || cd.name || '', phone: cd.phone || '',
      line1: sd.address?.line1 || '', line2: sd.address?.line2 || '', city: sd.address?.city || '', postal_code: sd.address?.postal_code || '', country: sd.address?.country || '',
      price_grosze: session.shipping_cost?.amount_total ?? undefined,
    };
    // Tylko „nowe” → „oplacone”: drugi webhook albo odświeżenie strony nic nie zdubluje
    const paidUpdate = {
      status: 'oplacone', email: cd.email || undefined, full_name: shipping.name, shipping,
      total_grosze: session.amount_total ?? undefined, updated_at: new Date().toISOString(),
    };
    let { data: order, error: upErr } = await admin.from('orders').update({ ...paidUpdate, paid_at: new Date().toISOString() }).eq('id', orderId).eq('status', 'nowe').select('*').maybeSingle();
    if (upErr && /column|schema cache/.test(upErr.message || '')) ({ data: order } = await admin.from('orders').update(paidUpdate).eq('id', orderId).eq('status', 'nowe').select('*').maybeSingle());
    if (!order) return null;
    // Ewidencja sprzedaży: wpis w dniu płatności
    recordLedger({ order, kind: 'sale', amountGrosze: order.total_grosze }).catch(() => {});

    // PDF-y do trwałego folderu zamówień (pliki z koszyka są czyszczone po czasie)
    const urls = [];
    try {
      await fs.mkdir(path.join(ordersDir, String(order.number)), { recursive: true });
      for (const [i, it] of (order.items || []).entries()) {
        const name = `PT${order.number}-${i + 1}-${it.dest}-${it.pages}s.pdf`;
        await fs.copyFile(path.join(pdfDir, it.pdfFile), path.join(ordersDir, String(order.number), name));
        urls.push(`/zamowienia-pliki/${order.number}/${name}`);
      }
      await admin.from('orders').update({ pdf_urls: urls }).eq('id', order.id);
    } catch (err) { console.error('[zamowienie] kopiowanie PDF', err.message); await admin.from('orders').update({ admin_note: `Brak pliku PDF – sprawdź! ${err.message}`.slice(0, 500) }).eq('id', order.id); }
    // Do druku w Gelato (domyślnie jako szkic do zatwierdzenia – GELATO_MODE=order wysyła od razu)
    if (urls.length && gelatoEnabled() && process.env.GELATO_AUTO !== '0') {
      try {
        const g = await sendOrderToGelato(admin, { ...order, pdf_urls: urls }, { ordersDir });
        console.log(`[gelato] zamówienie ${order.number} → ${g.draft ? 'szkic' : 'druk'} ${g.id}`);
      } catch (err) {
        console.error('[gelato]', err.message);
        await admin.from('orders').update({ gelato_status: 'błąd', admin_note: `Gelato: ${err.message}`.slice(0, 500) }).eq('id', order.id);
        notifyOwner(`⚠️ Zamówienie nr ${order.number} nie poszło do Gelato`, [err.message, 'Wyślij je ręcznie z panelu admina.']).catch(() => {});
      }
    }
    if (order.discount_code) {
      const { data: dc } = await admin.from('discount_codes').select('used').eq('code', order.discount_code).maybeSingle();
      if (dc) await admin.from('discount_codes').update({ used: (dc.used || 0) + 1 }).eq('code', order.discount_code);
    }
    const zl = (g) => `${(g / 100).toFixed(2).replace('.', ',')} zł`;
    await Promise.allSettled([
      emailOrderConfirmation({ ...order, items: (order.items || []).map((i) => ({ ...i, price_grosze: i.paid_grosze ?? i.price_grosze })) }, COUNTRIES_PL),
      notifyOwner(`💰 Nowe zamówienie nr ${order.number} – ${zl(order.total_grosze)}`, [
        `${shipping.name} <${order.email}>`,
        (order.items || []).map((i) => `${COUNTRIES_PL[i.dest] || i.dest}, ${i.pages} str.`).join(' · '),
        `${shipping.postal_code} ${shipping.city}, ${shipping.country}`,
        order.discount_code ? `Kod: ${order.discount_code}` : '',
      ].filter(Boolean)),
    ]);
    return order;
  }

  // Webhook Stripe (surowe body – potrzebne do sprawdzenia podpisu)
  r.post('/api/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const st = getStripe();
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!st || !secret) return res.status(503).send('Stripe nie jest skonfigurowany');
    let event;
    try { event = st.webhooks.constructEvent(req.body, req.get('stripe-signature'), secret); }
    catch (err) { console.warn('[stripe webhook] zły podpis', err.message); return res.status(400).send('Zły podpis'); }
    try {
      const s = event.data.object;
      if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') await fulfill(s);
      if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
        const id = s.metadata?.order_id || s.client_reference_id;
        if (id) await getAdminClient()?.from('orders').update({ status: 'anulowane', admin_note: event.type === 'checkout.session.expired' ? 'Płatność nie została dokończona.' : 'Płatność odrzucona.' }).eq('id', id).eq('status', 'nowe');
      }
      // Zwrot zrobiony w panelu Stripe → zamówienie „Zwrócone” + powiadomienie
      if (event.type === 'charge.refunded') {
        const ch = event.data.object;
        let orderId = ch.metadata?.order_id;
        if (!orderId && ch.payment_intent) { const pi = await st.paymentIntents.retrieve(ch.payment_intent); orderId = pi.metadata?.order_id; }
        const admin = getAdminClient();
        if (orderId && admin) {
          const full = ch.amount_refunded >= ch.amount;
          const zl = (g) => `${(g / 100).toFixed(2).replace('.', ',')} zł`;
          const { data: o } = await admin.from('orders').select('id, number, admin_note, user_id, email').eq('id', orderId).maybeSingle();
          if (o) recordLedger({ order: o, kind: 'refund', amountGrosze: ch.amount_refunded }).catch(() => {});
          const note = `${new Date().toLocaleDateString('pl-PL')}: zwrot ${zl(ch.amount_refunded)}${full ? ' (całość)' : ' (część)'}`;
          await admin.from('orders').update({ ...(full ? { status: 'zwrocone' } : {}), admin_note: [o?.admin_note, note].filter(Boolean).join('\n').slice(0, 2000), updated_at: new Date().toISOString() }).eq('id', orderId);
          if (o) notifyOwner(`↩️ Zwrot – zamówienie nr ${o.number}`, [note]).catch(() => {});
        }
      }
    } catch (err) { console.error('[stripe webhook]', err); return res.status(500).send('Błąd'); }
    res.json({ received: true });
  });

  // ── 3. Strona „Dziękujemy”: status zamówienia (i zapasowe potwierdzenie bez webhooka) ─
  r.get('/api/zamowienie/status', limiter(30, 10 * 60 * 1000), async (req, res) => {
    const st = getStripe(); const admin = getAdminClient();
    const sid = String(req.query.session_id || '');
    if (!st || !admin || !/^cs_[\w]+$/.test(sid)) return res.status(404).json({ error: 'Nie znaleziono zamówienia.' });
    try {
      const session = await st.checkout.sessions.retrieve(sid);
      if (session.payment_status === 'paid') await fulfill(session);
      const { data: order } = await admin.from('orders').select('number, status, total_grosze, items, email').eq('stripe_session_id', sid).maybeSingle();
      if (!order) return res.status(404).json({ error: 'Nie znaleziono zamówienia.' });
      res.json({ number: order.number, status: order.status, paid: order.status !== 'nowe' && order.status !== 'anulowane', total_grosze: order.total_grosze, email: order.email, items: (order.items || []).map((i) => ({ dest: i.dest, title: i.title, pages: i.pages })) });
    } catch (err) { console.error('[zamowienie status]', err.message); res.status(404).json({ error: 'Nie znaleziono zamówienia.' }); }
  });

  // Webhook Gelato (statusy druku i wysyłki). Adres: /api/gelato/webhook?token=GELATO_WEBHOOK_TOKEN
  r.post('/api/gelato/webhook', express.json({ limit: '1mb' }), async (req, res) => {
    const tok = process.env.GELATO_WEBHOOK_TOKEN;
    if (!tok || req.query.token !== tok) return res.status(401).send('Zły token');
    try { const admin = getAdminClient(); if (admin) await handleGelatoEvent(admin, req.body || {}); }
    catch (err) { console.error('[gelato webhook]', err.message); }
    res.json({ ok: true });
  });

  r.get('/api/platnosci/status', (_req, res) => res.json({ enabled: Boolean(process.env.STRIPE_SECRET_KEY && getAdminClient()), webhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET), mode: (process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live') ? 'live' : 'test' }));

  // Pliki PDF zamówień – tylko przez podpisany link (panel admina, Gelato)
  r.get('/zamowienia-pliki/:num/:name', async (req, res) => {
    const num = String(req.params.num), name = path.basename(String(req.params.name));
    if (!/^\d+$/.test(num) || !/\.pdf$/.test(name) || !checkFileToken(`/zamowienia-pliki/${num}/${name}`, req.query.t)) return res.status(404).end();
    res.sendFile(path.join(ordersDir, num, name), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  return r;
}
