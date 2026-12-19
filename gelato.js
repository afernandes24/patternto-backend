// gelato.js – wysyłanie opłaconych zamówień do druku w Gelato i statusy przesyłek.
//
// Zmienne w Railway:
//   GELATO_API_KEY         – klucz z Gelato → Developer → API keys
//   GELATO_MODE            – "draft" (domyślnie: zamówienie czeka w Gelato na Twoje zatwierdzenie)
//                            albo "order" (od razu do druku)
//   GELATO_PRODUCT_UID     – produkt (domyślnie album 21×28 cm w twardej oprawie, matowy)
//   GELATO_PAGECOUNT_EXTRA – korekta pageCount względem stron PDF-u bez okładki. Domyślnie -2: wg supportu Gelato pageCount = n (strony albumu), PDF = n+3 (okładka, pusta, n stron, pusta).
//   GELATO_WEBHOOK_TOKEN   – dowolny długi ciąg; ten sam dopisz w adresie webhooka w Gelato
import path from 'path';
import fs from 'fs/promises';
import { signedFileUrl } from './sign.js';
import { sendEmail, notifyOwner, esc } from './mailer.js';

export const DEFAULT_PRODUCT_UID = 'photobooks-hardcover_pf_210x280-mm-8x11-inch_pt_170-gsm-65lb-coated-silk_cl_4-4_ccl_4-4_bt_glued-left_ct_matt-lamination_prt_1-0_cpt_130-gsm-65-lb-cover-coated-silk_ver';
const productUid = () => process.env.GELATO_PRODUCT_UID || DEFAULT_PRODUCT_UID;
const key = () => process.env.GELATO_API_KEY || '';
export const gelatoEnabled = () => Boolean(key());
const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');

async function gelato(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'X-API-KEY': key(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const txt = await res.text();
  let json = null; try { json = JSON.parse(txt); } catch { /* tekst */ }
  if (!res.ok) throw new Error(`Gelato ${res.status}: ${(json?.message || txt || '').toString().slice(0, 300)}`);
  return json;
}

// Strony środka albumu w PDF-ie (bez okładki) – tyle płacimy Gelato
async function innerPages(file) {
  const txt = (await fs.readFile(file)).toString('latin1');
  return [...txt.matchAll(/\/MediaBox\s*\[\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+[\d.]+\s*\]/g)].filter((m) => Number(m[1]) < 700).length;
}

function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/);
  if (parts.length < 2) return { firstName: parts[0] || 'Klient', lastName: parts[0] || 'PatternTo' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts.at(-1) };
}

// Wysłanie zamówienia do Gelato. draft=true → szkic do zatwierdzenia w panelu Gelato.
export async function sendOrderToGelato(admin, order, { ordersDir, draft } = {}) {
  if (!gelatoEnabled()) throw new Error('Brak GELATO_API_KEY w Railway.');
  if (!order.pdf_urls?.length) throw new Error('Zamówienie nie ma plików PDF.');
  const s = order.shipping || {};
  if (!s.line1 || !s.city || !s.postal_code || !s.country) throw new Error('Brak pełnego adresu dostawy.');
  const isDraft = draft ?? (process.env.GELATO_MODE || 'draft') !== 'order';
  const extra = parseInt(process.env.GELATO_PAGECOUNT_EXTRA ?? '-2', 10) || 0;
  const items = [];
  for (const [i, rel] of order.pdf_urls.entries()) {
    const local = path.join(ordersDir, rel.replace(/^\/zamowienia-pliki\//, ''));
    const inner = await innerPages(local);
    items.push({
      itemReferenceId: `${order.number}-${i + 1}`,
      productUid: productUid(),
      quantity: 1,
      pageCount: inner + extra,
      files: [{ type: 'default', url: signedFileUrl(siteUrl(), rel) }],
    });
  }
  const body = {
    orderType: isDraft ? 'draft' : 'order',
    orderReferenceId: `PT${order.number}`,
    customerReferenceId: order.user_id || order.email,
    currency: 'PLN',
    items,
    shipmentMethodUid: 'normal',
    shippingAddress: {
      ...splitName(s.name || order.full_name),
      addressLine1: s.line1, addressLine2: s.line2 || undefined,
      city: s.city, postCode: s.postal_code, country: s.country,
      email: order.email, phone: s.phone || undefined,
    },
    metadata: [{ key: 'sklep', value: 'patternto' }, { key: 'zamowienie', value: String(order.number) }],
  };
  const res = await gelato('POST', process.env.GELATO_ORDER_URL || 'https://order.gelatoapis.com/v4/orders', body); // GELATO_ORDER_URL tylko do testów
  const status = isDraft ? 'draft' : (res?.fulfillmentStatus || 'created');
  await admin.from('orders').update({
    gelato_order_id: res?.id || null, gelato_status: status,
    ...(isDraft ? {} : { status: 'w_druku' }),
    updated_at: new Date().toISOString(),
  }).eq('id', order.id);
  return { id: res?.id, status, draft: isDraft, pageCounts: items.map((x) => x.pageCount) };
}

// Wymiary okładki według Gelato (do porównania z edytorem)
export async function gelatoCoverDimensions(pageCount) {
  return gelato('GET', `https://product.gelatoapis.com/v3/products/${encodeURIComponent(productUid())}/cover-dimensions?pageCount=${pageCount}`);
}

const STATUS_MAP = { printed: 'w_druku', in_production: 'w_druku', passed: 'w_druku', shipped: 'wyslane', in_transit: 'wyslane', delivered: 'dostarczone' };

// Webhook Gelato: zmiana statusu zamówienia (druk, wysyłka, doręczenie)
export async function handleGelatoEvent(admin, ev) {
  const ref = String(ev.orderReferenceId || '').replace(/^PT/, '');
  if (!/^\d+$/.test(ref)) return;
  const { data: order } = await admin.from('orders').select('*').eq('number', Number(ref)).maybeSingle();
  if (!order) return;
  const st = String(ev.fulfillmentStatus || ev.status || '').toLowerCase();
  const tracking = (ev.items || []).flatMap((it) => it.fulfillments || []).find((f) => f.trackingUrl || f.trackingCode) || {};
  const patch = { gelato_status: st || order.gelato_status, updated_at: new Date().toISOString() };
  if (STATUS_MAP[st] && order.status !== 'zwrocone' && order.status !== 'anulowane') patch.status = STATUS_MAP[st];
  if (tracking.trackingUrl || tracking.trackingCode) patch.admin_note = [order.admin_note, `Przesyłka: ${tracking.trackingCode || ''} ${tracking.trackingUrl || ''}`.trim()].filter(Boolean).join('\n').slice(0, 2000);
  await admin.from('orders').update(patch).eq('id', order.id);
  if (st === 'shipped' && order.status !== 'wyslane') {
    await emailShipped(order, tracking).catch(() => {});
    notifyOwner(`📦 Wysłano zamówienie nr ${order.number}`, [tracking.trackingCode ? `Nr przesyłki: ${tracking.trackingCode}` : 'Bez numeru przesyłki']).catch(() => {});
  }
  if (st === 'canceled' || st === 'cancelled') notifyOwner(`⚠️ Gelato anulowało zamówienie nr ${order.number}`, ['Sprawdź w panelu Gelato, dlaczego.']).catch(() => {});
}

async function emailShipped(order, t) {
  const link = t.trackingUrl ? `<p style="margin:18px 0"><a href="${esc(t.trackingUrl)}" style="display:inline-block;padding:13px 26px;background:#F2BCC9;color:#45332E;border-radius:24px;font-weight:bold;text-decoration:none">Śledź przesyłkę</a></p>` : '';
  const html = `<div style="background:#EEE8E3;padding:28px 12px;font-family:Arial,sans-serif;color:#45332E"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;padding:30px 28px">
    <h1 style="font-family:Georgia,serif;font-size:26px;margin:0 0 14px">Twój album jest w drodze!</h1>
    <p style="font-size:15px;line-height:1.6;margin:0">Zamówienie nr ${esc(order.number)} zostało wydrukowane i nadane.${t.trackingCode ? ` Numer przesyłki: <strong>${esc(t.trackingCode)}</strong>.` : ''}</p>${link}
    <p style="font-size:13px;color:#6E5A53;margin:16px 0 0">Gdyby z albumem było coś nie tak, odpisz na tego maila – pomożemy.</p></div></div>`;
  return sendEmail(order.email, `Album wysłany – zamówienie nr ${order.number} – PatternTo`, html, undefined, 'order');
}

// ── Wycena w Gelato (kalkulator w panelu admina) ─────────────────────────────
// Pyta Gelato o cenę druku jednego albumu (pages stron) i o metody wysyłki do Polski.
// Adres jest przykładowy – służy tylko do wyceny, nic nie jest zamawiane.
export async function quoteAlbum(pages) {
  if (!gelatoEnabled()) throw new Error('Brak GELATO_API_KEY w Railway.');
  const extra = parseInt(process.env.GELATO_PAGECOUNT_EXTRA ?? '-2', 10) || 0;
  const body = {
    orderReferenceId: `wycena-${pages}-${Date.now()}`,
    customerReferenceId: 'wycena',
    currency: 'PLN',
    allowMultipleQuotes: false,
    recipient: { country: 'PL', firstName: 'Jan', lastName: 'Kowalski', addressLine1: 'ul. Marszałkowska 1', city: 'Warszawa', postCode: '00-001', email: 'wycena@patternto.pl' },
    products: [{
      itemReferenceId: 'album', productUid: productUid(), quantity: 1,
      pageCount: pages + 2 + extra,                // tak jak przy prawdziwym zamówieniu (strony środka PDF-u + korekta)
      files: [{ type: 'default', url: `${siteUrl() || 'https://patternto.pl'}/store/img/logo.png` }],
    }],
  };
  const q = await gelato('POST', 'https://order.gelatoapis.com/v4/orders:quote', body);
  const quote = (q?.quotes || [])[0] || {};
  const prod = (quote.products || [])[0] || {};
  const ships = (quote.shipmentMethods || []).map((m) => ({ name: m.name, type: m.type, price: Number(m.price), currency: m.currency, days: [m.minDeliveryDays, m.maxDeliveryDays] }))
    .sort((a, b) => a.price - b.price);
  return { pages, product: Number(prod.price), currency: prod.currency || q?.currency || 'PLN', fulfillmentCountry: quote.fulfillmentCountry, shipping: ships };
}
