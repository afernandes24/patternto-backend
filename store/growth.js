/* PatternTo – licznik wejść (bez cookies), źródło wejścia, kod z linku (?kod=)
 * oraz zapis do newslettera (stopka i okienko „drugi album −10%”). Jak w Aktach Detektywa. */
(() => {
'use strict';
if (window.PT_OFFLINE_SITE) return;
const EXCLUDE = 'pt_nie_licz';
const excluded = () => document.cookie.split('; ').includes(`${EXCLUDE}=1`);
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { return null; } return null; };
const qs = new URLSearchParams(location.search);

// ── Licznik wejść ─────────────────────────────────────────────────────────
function vpath() {
  let p = location.pathname.replace(/\/$/, '') || '/';
  const k = (qs.get('kraj') || '').toUpperCase();
  if (/^\/(okladka|edytor)$/.test(p) && /^[A-Z]{2}$/.test(k)) p += `/${k}`;
  return p;
}
function send(data) {
  if (excluded()) return;
  const body = JSON.stringify({ w: navigator.webdriver ? 1 : 0, ...data });
  try { if (navigator.sendBeacon && navigator.sendBeacon('/api/stat', new Blob([body], { type: 'text/plain' }))) return; } catch { /* zapasowo fetch */ }
  fetch('/api/stat', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {});
}
const track = (step) => send({ p: `/_e/${step}`, q: '', r: '' });
window.PTTrack = track;

// ── Źródło wejścia w tej karcie (do zamówienia – wiadomo, co sprzedaje) ──
const TOUCH = 'pt-zrodlo';
function touchFromUrl() {
  const v = (k) => qs.get(k)?.trim().toLowerCase().slice(0, 80) || null;
  let ref = null;
  try { const h = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; if (h && h !== location.hostname.replace(/^www\./, '')) ref = h.slice(0, 100); } catch { ref = null; }
  const cid = qs.has('fbclid') ? 'fb' : qs.has('gclid') || qs.has('gbraid') || qs.has('wbraid') ? 'g' : qs.has('ttclid') ? 'tt' : null;
  const t = { s: v('utm_source'), m: v('utm_medium'), c: v('utm_campaign'), ct: qs.get('utm_content')?.trim().slice(0, 120) || null, ref, cid, lp: location.pathname.slice(0, 120) };
  if (ref && /(^|\.)(stripe\.com|checkout\.stripe\.com)$/.test(ref)) return null;
  return t.s || t.m || t.c || t.cid || t.ref ? t : null;
}
try { const t = touchFromUrl(); if (t || !sessionStorage.getItem(TOUCH)) sessionStorage.setItem(TOUCH, JSON.stringify(t || {})); } catch { /* bez pamięci */ }
const touch = () => { try { const t = JSON.parse(sessionStorage.getItem(TOUCH) || 'null'); return t && Object.keys(t).length ? t : null; } catch { return null; } };

// ── Kod rabatowy z linku (?kod=…) – wpisze się sam w koszyku ─────────────
const linkCode = (qs.get('kod') || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 40);
if (linkCode) store('pt-kod', JSON.stringify({ code: linkCode, at: Date.now() }));

// ── Newsletter ────────────────────────────────────────────────────────────
const SUBSCRIBED = 'pt-newsletter';
let info = { percent: 10, text: 'Chcę dostawać newsletter PatternTo z inspiracjami na albumy z podróży, promocjami i kodami rabatowymi na podany adres e-mail. Mogę wypisać się w każdej chwili.' };
const infoP = fetch('/api/newsletter/zgoda').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) info = { ...info, ...j }; return info; }).catch(() => info);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let seq = 0;

function formHtml(src, big) {
  const id = `nl${++seq}`;
  return `<form class="nl-form${big ? ' nl-big' : ''}" data-src="${esc(src)}" novalidate>
    <div class="nl-row"><label class="sr-only" for="${id}e">Twój e-mail</label>
      <input id="${id}e" name="email" type="email" autocomplete="email" placeholder="Twój e-mail" required>
      <button class="s-btn s-btn-primary" type="submit">Odbierz kod</button></div>
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <label class="nl-consent"><input type="checkbox" name="zgoda" required><span>${esc(info.text)} Szczegóły: <a href="/polityka-prywatnosci" target="_blank">polityka prywatności</a>.</span></label>
    <div class="nl-msg" role="status" aria-live="polite"></div>
  </form>`;
}
function bind(form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('.nl-msg');
    const show = (type, text) => { msg.className = `nl-msg form-msg ${type}`; msg.textContent = text; };
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return show('err', 'Wpisz poprawny adres e-mail.');
    if (!form.zgoda.checked) return show('err', 'Zaznacz zgodę, żeby dostać kod.');
    const btn = form.querySelector('button'); btn.disabled = true;
    try {
      const r = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, zgoda: true, zrodlo: form.dataset.src, website: form.website.value }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Nie udało się zapisać.');
      store(SUBSCRIBED, String(Date.now()));
      track('newsletter');
      form.querySelector('.nl-row').hidden = true; form.querySelector('.nl-consent').hidden = true;
      show('ok', j.already ? 'Ten adres jest już zapisany – kod znajdziesz w mailu powitalnym.' : 'Sprawdź skrzynkę i kliknij link w mailu – zaraz potem dostaniesz kod. (Zajrzyj też do „Oferty” albo spamu.)');
    } catch (err) { show('err', err.message); btn.disabled = false; }
  });
}
function fill(root = document) {
  root.querySelectorAll('[data-newsletter]:not([data-ready])').forEach((box) => {
    box.dataset.ready = '1';
    if (box.dataset.newsletter === 'stopka' && (store(SUBSCRIBED) || /^\/admin/.test(location.pathname))) { box.remove(); return; }
    const big = box.dataset.newsletter === 'strona';
    box.innerHTML = `${box.dataset.title === 'off' ? '' : `<p class="nl-title">Drugi album <strong>−${info.percent}%</strong></p><p class="nl-lead">Zapisz się do newslettera: raz w tygodniu inspiracja na album z podróży i kod rabatowy, a na start <strong>−${info.percent}% na drugi album</strong>.</p>`}${formHtml(box.dataset.newsletter || 'strona', big)}`;
    bind(box.querySelector('form'));
  });
}

// Okienko: komputer – gdy kursor wyjeżdża w stronę zamknięcia karty; telefon – po ok. 45 s. Najwyżej raz na 14 dni.
const SEEN = 'pt-popup-newsletter';
const SKIP = /^\/(koszyk|zamowienie|konto|logowanie|rejestracja|nie-pamietam-hasla|admin|newsletter|edytor|okladka|wkrotce|regulamin|polityka|nota-prawna|zwroty|dostawa|wiadomosc|qr)/;
function popup() {
  if (SKIP.test(location.pathname) || store(SUBSCRIBED)) return;
  const seen = Number(store(SEEN) || 0);
  if (seen && Date.now() - seen < 14 * 864e5) return;
  let armed = false, shown = false;
  const open = () => {
    if (!armed || shown) return;
    shown = true; store(SEEN, String(Date.now()));
    const wrap = document.createElement('div');
    wrap.className = 'nl-pop';
    wrap.innerHTML = `<div class="nl-pop-box card" role="dialog" aria-modal="true" aria-labelledby="nlPopT">
      <button type="button" class="nl-close" aria-label="Zamknij">×</button>
      <p class="hand nl-pop-eyebrow">Zanim pojedziesz dalej…</p>
      <h2 id="nlPopT">Drugi album −${info.percent}%</h2>
      <p>Zapisz się do newslettera, a dostaniesz kod: przy dwóch albumach drugi jest o ${info.percent}% tańszy. Do tego raz w tygodniu kierunek tygodnia i kod rabatowy.</p>
      <div data-newsletter="okienko" data-title="off"></div></div>`;
    document.body.append(wrap);
    fill(wrap);
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('.nl-close').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    wrap.querySelector('input[type=email]')?.focus({ preventScroll: true });
  };
  setTimeout(() => { armed = true; }, 8000);
  document.addEventListener('mouseout', (e) => { if (e.clientY <= 0 && !e.relatedTarget) open(); });
  if (window.matchMedia('(hover: none)').matches) setTimeout(() => { armed = true; open(); }, 45000);
}

// ── Opinie klientów (zatwierdzone w panelu) ──────────────────────────────
const stars = (n) => `<span class="stars" aria-label="${n} z 5">${'★'.repeat(n)}<span class="stars-off">${'★'.repeat(5 - n)}</span></span>`;
async function fillReviews() {
  for (const box of document.querySelectorAll('[data-reviews]:not([data-ready])')) {
    box.dataset.ready = '1';
    const kraj = box.dataset.kraj || new URLSearchParams(location.search).get('kraj') || '';
    let j = null;
    try { j = await fetch(`/api/opinie?ile=${box.dataset.ile || 6}${kraj ? `&kraj=${encodeURIComponent(kraj)}` : ''}`).then((r) => (r.ok ? r.json() : null)); } catch { j = null; }
    if (!j || !j.count) { box.hidden = true; continue; }
    box.hidden = false;
    box.innerHTML = `<div class="rev-head"><h2 class="sec-title">${esc(box.dataset.title || 'Co mówią podróżnicy')}</h2>
      <p class="rev-avg">${stars(Math.round(j.avg))} <strong>${String(j.avg).replace('.', ',')}</strong> / 5 · ${j.count} ${j.count === 1 ? 'opinia' : j.count % 10 >= 2 && j.count % 10 <= 4 && (j.count % 100 < 10 || j.count % 100 >= 20) ? 'opinie' : 'opinii'}</p></div>
      <div class="rev-grid">${j.reviews.map((r) => `<figure class="rev-card">${r.photo ? `<img src="${esc(r.photo)}" alt="Album od klienta: ${esc(r.dests.join(', '))}" loading="lazy" width="400" height="300">` : ''}
        <figcaption>${stars(r.rating)}<blockquote>${esc(r.body)}</blockquote><p class="rev-meta"><strong>${esc(r.author)}</strong>${r.dests.length ? ` · album: ${esc(r.dests.join(', '))}` : ''}</p></figcaption></figure>`).join('')}</div>`;
  }
}

const start = () => {
  send({ p: vpath(), q: location.search.slice(1, 1000), r: document.referrer || '' });
  infoP.then(() => { fill(); popup(); });
  fillReviews();
};
if (window.PT) Object.assign(window.PT, { track, touch, fillNewsletter: fill });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
