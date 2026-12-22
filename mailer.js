// mailer.js
// E-maile przez Resend (https://resend.com) i powiadomienia na Telegram – tak jak w Akta Detektywa.
//
// Zmienne środowiskowe:
//   RESEND_API_KEY      – klucz z Resend
//   EMAIL_FROM          – np. "PatternTo <zamowienia@twoja-domena.pl>" (domena zweryfikowana w Resend)
//   CONTACT_EMAIL       – Twój adres: tu przychodzą powiadomienia, na niego klient odpowiada
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID – opcjonalnie, powiadomienia na telefon
// Bez kluczy nic się nie wysyła – sklep działa dalej, a w logach jest informacja.

const SITE_NAME = 'PatternTo';
const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export let lastEmailError = '';

export function mailStatus() {
  return {
    resend: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    from: process.env.EMAIL_FROM || '',
    ownerEmail: process.env.CONTACT_EMAIL || '',
    telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    lastError: lastEmailError,
  };
}

// Licznik maili (limit Resend) – podpina go growth/email-budget.js
let emailHook = null;
export const setEmailHook = (fn) => { emailHook = fn; };

// kind: 'order' (zamówienia), 'system' (zapisy, odpowiedzi, powiadomienia), 'marketing' (newsletter, serie)
export async function sendEmail(to, subject, html, replyTo, kind = 'system') {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (emailHook && key && from && !(await emailHook.canSend(kind).catch(() => true))) {
    lastEmailError = `pominięto „${subject}” – limit maili (${kind})`;
    console.warn('[email]', lastEmailError);
    return false;
  }
  if (!key || !from) {
    lastEmailError = 'brak RESEND_API_KEY / EMAIL_FROM';
    console.warn(`[email] Pominięto „${subject}” do ${to} – ${lastEmailError}`);
    return false;
  }
  try {
    const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, html, reply_to: replyTo || process.env.SHOP_EMAIL || process.env.CONTACT_EMAIL || undefined }),
      signal: AbortSignal.timeout(15000),
    });
    emailHook?.log(kind, res.ok, res.status).catch(() => {});
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      lastEmailError = res.status === 429 ? 'Resend: wyczerpany limit maili (429)' : `Resend ${res.status}: ${txt.slice(0, 200)}`;
      console.error('[email]', lastEmailError);
      return false;
    }
    lastEmailError = '';
    return true;
  } catch (err) {
    lastEmailError = `brak połączenia z Resend (${err.message})`;
    console.error('[email]', lastEmailError);
    return false;
  }
}

export async function telegram(title, lines = []) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  // Na wspólnym czacie z Aktami: każda wiadomość zaczyna się od „📒 PatternTo”
  const text = [`📒 <b>PatternTo</b> · <b>${esc(title)}</b>`, ...lines.map((l) => esc(l).slice(0, 900))].join('\n');
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch { return false; }
}

// ── Wygląd maili (jak strona: beż, róż, Anton) ──────────────────────────────
export function layout({ eyebrow, title, body, button, footer }) {
  return `<!doctype html><html lang="pl"><head><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#EEE8E3;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEE8E3;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
  <tr><td style="padding:0 4px 16px;">${siteUrl() ? `<img src="${siteUrl()}/store/img/logo.png" alt="${SITE_NAME}" width="230" style="display:block;width:230px;height:auto;border:0">` : `<span style="font-family:Georgia,serif;font-weight:700;font-size:26px;color:#BD7168">${SITE_NAME}</span>`}</td></tr>
  <tr><td style="background:#FFFFFF;border:1px solid #E0D3CB;border-radius:14px;padding:30px 28px;font-family:Arial,Helvetica,sans-serif;color:#45332E;">
    ${eyebrow ? `<p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;color:#C47A8E;">${esc(eyebrow)}</p>` : ''}
    ${title ? `<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-weight:700;font-size:28px;line-height:1.2;color:#45332E;">${esc(title)}</h1>` : ''}
    ${body}
    ${button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="background:#F2BCC9;border-radius:24px;"><a href="${esc(button.href)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:#45332E;text-decoration:none;">${esc(button.label)}</a></td></tr></table>` : ''}
  </td></tr>
  <tr><td style="padding:16px 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#6E5A53;text-align:center;">${footer || `${SITE_NAME} · albumy z podróży w twardej oprawie${siteUrl() ? ` · <a href="${siteUrl()}" style="color:#6E5A53">${esc(siteUrl().replace(/^https?:\/\//, ''))}</a>` : ''}`}</td></tr>
</table></td></tr></table></body></html>`;
}
const P = (t) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(t)}</p>`;

// Powiadomienie dla Ciebie (mail na CONTACT_EMAIL + Telegram)
export async function notifyOwner(subject, lines, replyTo) {
  await telegram(`✉️ ${subject}`, lines.slice(0, 4));
  const to = process.env.CONTACT_EMAIL;
  if (!to) return false;
  const html = layout({ eyebrow: 'Powiadomienie ze sklepu', title: subject, body: lines.map(P).join(''), button: siteUrl() ? { href: `${siteUrl()}/admin`, label: 'Otwórz panel admina' } : null });
  return sendEmail(to, `[${SITE_NAME}] ${subject}`, html, replyTo);
}

export const threadUrl = (token) => `${siteUrl()}/wiadomosc/${token}`;

// Twoja odpowiedź z panelu → mail do klienta z linkiem do rozmowy
export async function emailClientReply(thread, body, history = []) {
  const prev = history.slice(-3).map((h) => `<div style="border-left:3px solid #E0D3CB;padding:2px 0 2px 12px;margin:0 0 10px;color:#6E5A53;font-size:13px;line-height:1.5;white-space:pre-wrap"><strong>${esc(h.who)}:</strong> ${esc(String(h.body).slice(0, 600))}</div>`).join('');
  const html = layout({
    eyebrow: thread.topic || 'Twoja wiadomość',
    title: `Cześć${thread.name && !thread.name.includes('@') ? ` ${thread.name}` : ''}!`,
    body: P(body) + (prev ? `<p style="font-size:12px;color:#999;margin:18px 0 8px">Wcześniej w rozmowie:</p>${prev}` : ''),
    button: thread.token && siteUrl() ? { href: threadUrl(thread.token), label: 'Odpisz na stronie' } : null,
    footer: `Możesz też po prostu odpowiedzieć na tego maila.<br>${SITE_NAME}`,
  });
  return sendEmail(thread.email, `Odpowiedź: ${thread.topic || 'Twoja wiadomość'} – ${SITE_NAME}`, html);
}

// Potwierdzenie przyjęcia wiadomości z formularza
export async function emailContactReceived(thread) {
  const html = layout({
    eyebrow: 'Kontakt', title: 'Dostaliśmy Twoją wiadomość',
    body: P('Dziękujemy! Odpowiemy e-mailem, zwykle w ciągu 1–2 dni roboczych.') + `<div style="border-left:3px solid #E0D3CB;padding:2px 0 2px 12px;color:#6E5A53;font-size:13px;white-space:pre-wrap">${esc(String(thread.body).slice(0, 1500))}</div>`,
    button: thread.token && siteUrl() ? { href: threadUrl(thread.token), label: 'Zobacz rozmowę' } : null,
  });
  return sendEmail(thread.email, `Dostaliśmy Twoją wiadomość – ${SITE_NAME}`, html);
}

// Potwierdzenie zamówienia (użyje go płatność Stripe). Zawiera informację o braku prawa odstąpienia.
export async function emailOrderConfirmation(order, countries = {}) {
  const zl = (g) => `${(g / 100).toFixed(2).replace('.', ',')} zł`;
  const rows = (order.items || []).map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #F1E4DC;font-size:14px">Album ${esc(countries[i.dest] || i.dest)}, ${i.pages} stron, twarda oprawa</td><td style="padding:8px 0;border-bottom:1px solid #F1E4DC;font-size:14px;text-align:right">${zl(i.price_grosze || 0)}</td></tr>`).join('');
  const html = layout({
    eyebrow: `Zamówienie nr ${order.number}`, title: 'Dziękujemy za zamówienie!',
    body: P('Płatność została zaakceptowana. Twój album trafia teraz do druku – numer przesyłki wyślemy, gdy tylko album zostanie nadany. Zwykle album dociera w 5–7 dni roboczych (w okresach przedświątecznych lub przy opóźnieniach kuriera może to potrwać dłużej).')
      + `<table role="presentation" width="100%" style="border-collapse:collapse;margin:8px 0 14px">${rows}<tr><td style="padding:10px 0;font-weight:bold">Razem</td><td style="padding:10px 0;font-weight:bold;text-align:right">${zl(order.total_grosze)}</td></tr></table>`
      + `<p style="margin:0;font-size:12px;line-height:1.5;color:#6E5A53">Album jest produktem personalizowanym, wykonanym według Twojego projektu – zgodnie z art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta nie przysługuje prawo odstąpienia od umowy. Reklamacje wad: ${siteUrl() ? `<a href="${siteUrl()}/zwroty-i-reklamacje" style="color:#6E5A53">zwroty i reklamacje</a>. Zamówienie złożone zgodnie z <a href="${siteUrl()}/regulamin" style="color:#6E5A53">regulaminem sklepu</a>` : 'strona Zwroty i reklamacje'}.</p>`,
    button: siteUrl() ? { href: `${siteUrl()}/konto`, label: 'Moje zamówienia' } : null,
  });
  return sendEmail(order.email, `Zamówienie nr ${order.number} przyjęte – ${SITE_NAME}`, html, undefined, 'order');
}

export async function emailTest(to) {
  return sendEmail(to, `Test wysyłki – ${SITE_NAME}`, layout({ eyebrow: 'Test', title: 'Maile działają', body: P('Jeśli to czytasz, wysyłka przez Resend jest poprawnie ustawiona.') }));
}
