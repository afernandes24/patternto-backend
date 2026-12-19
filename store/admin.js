/* PatternTo – panel admina.
 * Wejście tylko dla kont z profiles.is_admin = true (serwer sprawdza token przy każdym zapytaniu).
 * Działy: Pulpit, Zamówienia, Wiadomości, Wzory i grafiki, Użytkownicy, Ceny, Kody rabatowe. */
(() => {
'use strict';
const { esc } = window.PT;
const root = document.getElementById('adminRoot');
const OFFLINE = Boolean(window.PT_OFFLINE_SITE);
const go = (href) => { if (window.PT_NAVIGATE) window.PT_NAVIGATE(href); else location.href = href; };
const zl = (v) => `${Number(v).toFixed(2).replace('.', ',')} zł`;
const date = (d) => new Date(d).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const ORDER_STATUS = { nowe: 'Nowe (czeka na płatność)', oplacone: 'Opłacone', w_druku: 'W druku', wyslane: 'Wysłane', dostarczone: 'Dostarczone', anulowane: 'Anulowane', zwrocone: 'Zwrócone' };
const MSG_STATUS = { nowa: 'Nowa', przeczytana: 'Przeczytana', odpowiedziana: 'Odpowiedziana', zamknieta: 'Zamknięta' };
const SECTIONS = window.PT_ADMIN_EXTRA && !window.PT_OFFLINE_SITE
  ? [['pulpit', 'Pulpit'], ['statystyki', 'Statystyki'], ['zamowienia', 'Zamówienia'], ['wiadomosci', 'Wiadomości'], ['opinie', 'Opinie'], ['ewidencja', 'Ewidencja'], ['uzytkownicy', 'Użytkownicy'], ['rabaty', 'Kody rabatowe'], ['maile', 'Maile'], ['newsletter', 'Newsletter'], ['gotowe', 'Gotowe okładki'], ['media', 'Wzory i grafiki'], ['zapisy', 'Zapisy „Wkrótce”'], ['ceny', 'Ceny']]
  : [['pulpit', 'Pulpit'], ['zamowienia', 'Zamówienia'], ['wiadomosci', 'Wiadomości'], ['gotowe', 'Gotowe okładki'], ['zapisy', 'Zapisy „Wkrótce”'], ['media', 'Wzory i grafiki'], ['uzytkownicy', 'Użytkownicy'], ['ceny', 'Ceny'], ['rabaty', 'Kody rabatowe']];
let section = 'pulpit';

// ── Dane przykładowe (tylko w wersji podglądowej bez serwera) ────────────────
const demo = (() => {
  const now = Date.now();
  const d = (h) => new Date(now - h * 3600000).toISOString();
  return {
    me: { email: 'admin@przyklad.pl', full_name: 'Admin', is_admin: true, id: 'me' },
    orders: [
      { id: 'o3', number: 1003, created_at: d(3), email: 'ania@przyklad.pl', full_name: 'Anna Wiśniewska', items: [{ dest: 'GR', pages: 40 }], total_grosze: 17900, status: 'oplacone', pdf_urls: ['#'], gelato_status: 'created', admin_note: '' },
      { id: 'o2', number: 1002, created_at: d(30), email: 'tomek@przyklad.pl', full_name: 'Tomasz Lis', items: [{ dest: 'HR', pages: 60 }, { dest: 'IT', pages: 30 }], total_grosze: 37800, status: 'w_druku', pdf_urls: ['#', '#'], gelato_status: 'in_production', admin_note: 'Prosił o szybką wysyłkę' },
      { id: 'o1', number: 1001, created_at: d(120), email: 'ola@przyklad.pl', full_name: 'Aleksandra Nowicka', items: [{ dest: 'ME', pages: 24 }], total_grosze: 13100, status: 'wyslane', pdf_urls: ['#'], gelato_status: 'shipped', admin_note: '' },
    ],
    messages: [
      { id: 'm2', created_at: d(2), name: 'Kasia', email: 'kasia@przyklad.pl', topic: 'Pytanie o album', order_number: '', body: 'Czy mogę zrobić album z dwóch krajów naraz?', status: 'nowa', admin_note: '' },
      { id: 'm1', created_at: d(50), name: 'Tomasz', email: 'tomek@przyklad.pl', topic: 'Zamówienie', order_number: '1002', body: 'Kiedy album zostanie wysłany?', status: 'odpowiedziana', admin_note: 'Odpisane 12.12' },
    ],
    users: [
      { id: 'me', email: 'admin@przyklad.pl', full_name: 'Admin', is_admin: true, created_at: d(500) },
      { id: 'u2', email: 'ania@przyklad.pl', full_name: 'Anna', is_admin: false, created_at: d(5) },
      { id: 'u3', email: 'tomek@przyklad.pl', full_name: 'Tomasz', is_admin: false, created_at: d(40) },
    ],
    prices: { basePLN: 119, perTwoPagesPLN: 3, shippingPLN: 0 },
    codes: [{ code: 'WITAJ10', percent: 10, amount_grosze: null, used: 4, max_uses: 100, valid_until: null, active: true, note: 'Dla nowych klientów' }],
    ready: [],
    media: {
      wzory: Object.keys(window.PT_MEDIA?.wzory || {}).map((name) => ({ name, source: 'repo' })),
      okladki: Object.keys(window.PT_MEDIA?.okladki || {}).map((name) => ({ name, source: 'repo' })),
    },
  };
})();

async function demoApi(method, url, body) {
  const [, , , res, id] = url.split('/');
  const find = (list, key = 'id') => list.find((x) => x[key] === decodeURIComponent(id));
  if (res === 'me') return demo.me;
  if (res?.startsWith('gotowe-okladki')) {
    if (method === 'GET') return demo.ready;
    if (method === 'POST') { const c = { id: String(Date.now()), ...body, active: true }; demo.ready.push(c); return c; }
    if (method === 'PATCH') return Object.assign(demo.ready.find((x) => x.id === id), body);
    if (method === 'DELETE') { demo.ready = demo.ready.filter((x) => x.id !== id); return {}; }
  }
  if (res === 'podsumowanie') return { orders: demo.orders.length, newMessages: demo.messages.filter((m) => m.status === 'nowa').length, users: demo.users.length, revenue30PLN: demo.orders.reduce((s, o) => s + o.total_grosze, 0) / 100, orders30: demo.orders.length };
  if (res?.startsWith('zamowienia')) { if (method === 'PATCH') return Object.assign(find(demo.orders), body); return demo.orders; }
  if (res === 'gelato') return { enabled: false, mode: 'draft', webhook: false };
  if (res === 'maile') return url.endsWith('/test') ? { ok: true } : { resend: false, from: '', ownerEmail: '', telegram: false, lastError: '' };
  if (res === 'wiadomosci' && id && method === 'GET') { const m = find(demo.messages); return { ...m, replies: m.replies || [] }; }
  if (res === 'wiadomosci' && url.endsWith('/odpowiedz')) { const m = demo.messages.find((x) => x.id === id); m.replies = [...(m.replies || []), { author: 'admin', body: body.body, created_at: new Date().toISOString() }]; m.status = 'odpowiedziana'; return { ok: true, sent: false, warning: 'Podgląd: w prawdziwym sklepie klient dostałby tę odpowiedź mailem.' }; }
  if (res === 'wiadomosci') { if (method === 'PATCH') return Object.assign(find(demo.messages), body); if (method === 'DELETE') { demo.messages = demo.messages.filter((m) => m.id !== id); return {}; } return demo.messages; }
  if (res === 'uzytkownicy') { if (method === 'PATCH') return Object.assign(find(demo.users), body); return demo.users; }
  if (res === 'ceny') { if (method === 'PUT') Object.assign(demo.prices, body); return demo.prices; }
  if (res === 'rabaty') {
    if (method === 'POST') { const c = { code: body.code.toUpperCase(), percent: body.percent ? +body.percent : null, amount_grosze: body.amountPLN ? body.amountPLN * 100 : null, used: 0, max_uses: body.maxUses || null, valid_until: body.validUntil || null, active: true, note: body.note }; demo.codes.unshift(c); return c; }
    if (method === 'PATCH') return Object.assign(find(demo.codes, 'code'), body);
    if (method === 'DELETE') { demo.codes = demo.codes.filter((c) => c.code !== decodeURIComponent(id)); return {}; }
    return demo.codes;
  }
  if (res === 'media') {
    const kind = id;
    if (method === 'POST') { const item = { name: body.name, source: 'panel', preview: body.preview }; demo.media[kind].unshift(item); return item; }
    if (method === 'DELETE') { demo.media[kind] = demo.media[kind].filter((m) => m.name !== decodeURIComponent(url.split('/')[5])); return {}; }
    return demo.media[kind];
  }
  return {};
}

// ── Zapytania do API (z tokenem zalogowanego admina) ─────────────────────────
async function api(method, url, body, raw) {
  if (OFFLINE) return demoApi(method, url, body);
  const session = await window.PT.getSession();
  const headers = { Authorization: `Bearer ${session?.access_token || ''}` };
  let payload;
  if (raw) { headers['Content-Type'] = 'application/octet-stream'; headers['X-File-Name'] = encodeURIComponent(raw.name); payload = raw; }
  else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(url, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(json.error || `Błąd ${res.status}`); e.status = res.status; throw e; }
  return json;
}

const flash = (text, type = 'ok') => {
  const box = document.getElementById('adminFlash');
  box.className = `form-msg ${type}`;
  box.textContent = text;
  clearTimeout(flash.t);
  flash.t = setTimeout(() => { box.className = ''; box.textContent = ''; }, 3500);
};
const sel = (opts, value, attrs = '') => `<select ${attrs}>${Object.entries(opts).map(([k, v]) => `<option value="${k}"${k === value ? ' selected' : ''}>${v}</option>`).join('')}</select>`;

// ── Działy ───────────────────────────────────────────────────────────────────
async function viewPulpit(el) {
  const s = await api('GET', '/api/admin/podsumowanie');
  el.innerHTML = `<div class="stats">
    <div class="card stat"><span>Zamówienia (wszystkie)</span><strong>${s.orders}</strong></div>
    <div class="card stat"><span>Przychód – 30 dni</span><strong>${zl(s.revenue30PLN)}</strong><small>${s.orders30} opłaconych zamówień</small></div>
    <div class="card stat"><span>Nowe wiadomości</span><strong>${s.newMessages}</strong></div>
    <div class="card stat"><span>Konta klientów</span><strong>${s.users}</strong></div>
  </div>
  <div id="pulpitExtra"></div>
  <div class="card" style="margin-top:18px" id="mailCard"><h2 style="margin-top:0;font-size:20px">Maile i powiadomienia</h2><p class="small">Sprawdzam…</p></div>`;
  if (window.PT_ADMIN_EXTRA?.pulpit && !OFFLINE) window.PT_ADMIN_EXTRA.pulpit(el.querySelector('#pulpitExtra'), { api, flash, esc, zl, date, OFFLINE, show: (n) => show(n) }).catch(() => {});
  const m = await api('GET', '/api/admin/maile');
  const ok = (b) => (b ? '<span class="badge" style="background:#E6F2E4">działa</span>' : '<span class="badge" style="background:#FBE3E0">nie ustawione</span>');
  const card = el.querySelector('#mailCard');
  card.innerHTML = `<h2 style="margin-top:0;font-size:20px">Maile i powiadomienia</h2>
    <p>Wysyłka maili (Resend): ${ok(m.resend)} ${m.from ? `<span class="small">nadawca: ${esc(m.from)}</span>` : ''}</p>
    <p>Powiadomienia na Twój e-mail: ${ok(m.ownerEmail)} ${m.ownerEmail ? `<span class="small">${esc(m.ownerEmail)}</span>` : '<span class="small">ustaw CONTACT_EMAIL</span>'}</p>
    <p>Powiadomienia na Telegram: ${ok(m.telegram)}</p>
    ${m.lastError ? `<p class="small" style="color:var(--warn)">Ostatni błąd: ${esc(m.lastError)}</p>` : ''}
    <form class="row-gap" id="mailTest"><input name="to" type="email" placeholder="e-mail do testu (domyślnie Twój)" style="flex:1 1 220px;padding:10px;border:1px solid var(--line-2);border-radius:8px;font:inherit">
    <button class="s-btn" type="submit">Wyślij maila testowego</button></form>`;
  const gcard = document.createElement('div');
  gcard.className = 'card'; gcard.style.marginTop = '18px';
  const g = await api('GET', '/api/admin/gelato').catch(() => ({ enabled: false }));
  gcard.innerHTML = `<h2 style="margin-top:0;font-size:20px">Druk w Gelato</h2>
    <p>Połączenie: ${ok(g.enabled)} ${g.enabled ? `<span class="small">tryb: ${g.mode === 'order' ? 'od razu do druku' : 'szkic do zatwierdzenia'}</span>` : '<span class="small">ustaw GELATO_API_KEY</span>'}</p>
    <p>Statusy przesyłek (webhook): ${ok(g.webhook)}</p>
    ${g.enabled ? `<form class="row-gap" id="coverCheck"><input name="n" type="number" min="30" max="100" step="2" value="40" style="width:90px;padding:10px;border:1px solid var(--line-2);border-radius:8px;font:inherit"> <button class="s-btn" type="submit">Sprawdź wymiary okładki</button></form><div id="coverOut" class="small" style="margin-top:8px"></div>` : ''}`;
  card.after(gcard);
  gcard.querySelector('#coverCheck')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = parseInt(e.target.n.value, 10);
    const ourSpine = n <= 58 ? 6 : n <= 78 ? 9 : 11; // jak spineMm w edytorze (szablony Gelato)
    const r = await api('GET', `/api/admin/gelato?strony=${n}`).catch((err) => ({ coverError: err.message }));
    gcard.querySelector('#coverOut').innerHTML = r.coverError ? `Błąd: ${esc(r.coverError)}` : `<pre style="white-space:pre-wrap;background:#fff;padding:10px;border-radius:8px;max-height:260px;overflow:auto">${esc(JSON.stringify(r.cover, null, 1))}</pre>Nasz edytor: grzbiet ${ourSpine.toFixed(1)} mm, okładka ${(472 + ourSpine).toFixed(1)} × 326 mm.`;
  });
  card.querySelector('#mailTest').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/admin/maile/test', { to: e.target.to.value.trim() }); flash('Mail testowy wysłany – sprawdź skrzynkę (też spam).'); }
    catch (err) { flash(err.message, 'err'); }
  });
}

async function viewZamowienia(el) {
  const filter = el.dataset.filter || '';
  const list = await api('GET', `/api/admin/zamowienia${filter ? `?status=${filter}` : ''}`);
  el.innerHTML = `<div class="admin-bar"><label class="small">Status: ${sel({ '': 'Wszystkie', ...ORDER_STATUS }, filter, 'id="orderFilter"')}</label></div>
  ${list.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>Nr</th><th>Data</th><th>Klient</th><th>Albumy</th><th>Kwota</th><th>Status</th><th>PDF / Gelato</th><th>Notatka</th></tr></thead><tbody>
  ${list.map((o) => `<tr data-id="${esc(o.id)}">
    <td><strong>${o.number}</strong></td><td>${date(o.created_at)}</td>
    <td>${esc(o.full_name || '')}<br><a href="mailto:${esc(o.email)}">${esc(o.email)}</a>${o.shipping?.city ? `<br><span class="small">${esc([o.shipping.line1, o.shipping.line2].filter(Boolean).join(', '))}<br>${esc(o.shipping.postal_code)} ${esc(o.shipping.city)}, ${esc(o.shipping.country)}${o.shipping.phone ? `<br>tel. ${esc(o.shipping.phone)}` : ''}</span>` : ''}${o.discount_code ? `<br><span class="small">kod: ${esc(o.discount_code)}</span>` : ''}</td>
    <td>${(o.items || []).map((i) => `${esc(window.PT.COUNTRIES[i.dest] || i.dest || '')}, ${i.pages} str.`).join('<br>')}</td>
    <td>${zl(o.total_grosze / 100)}</td>
    <td>${sel(ORDER_STATUS, o.status, 'data-act="status"')}</td>
    <td>${(o.pdf_links || o.pdf_urls || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">PDF ${i + 1}</a>`).join(' ') || '–'}<br><span class="small">Gelato: ${esc(o.gelato_status || 'nie wysłano')}</span>
      ${['oplacone', 'w_druku'].includes(o.status) && (!o.gelato_order_id || o.gelato_status === 'błąd') ? `<br><button type="button" class="linklike" data-act="gelato-draft">Szkic w Gelato</button> · <button type="button" class="linklike" data-act="gelato-order">Do druku</button>` : ''}
      ${['oplacone'].includes(o.status) && o.gelato_order_id && o.gelato_status === 'draft' ? `<br><button type="button" class="linklike" data-act="gelato-redraft">Wyślij szkic ponownie</button>` : ''}</td>
    <td><textarea data-act="note" rows="2">${esc(o.admin_note || '')}</textarea></td></tr>`).join('')}
  </tbody></table></div>` : '<p class="small">Brak zamówień.</p>'}`;
  el.querySelector('#orderFilter').addEventListener('change', (e) => { el.dataset.filter = e.target.value; viewZamowienia(el); });
  el.querySelectorAll('tr[data-id]').forEach((tr) => {
    tr.querySelector('[data-act=status]').addEventListener('change', async (e) => { await api('PATCH', `/api/admin/zamowienia/${tr.dataset.id}`, { status: e.target.value }); flash('Zapisano status.'); });
    tr.querySelector('[data-act=note]').addEventListener('change', async (e) => { await api('PATCH', `/api/admin/zamowienia/${tr.dataset.id}`, { admin_note: e.target.value }); flash('Zapisano notatkę.'); });
    tr.querySelectorAll('[data-act^=gelato]').forEach((b) => b.addEventListener('click', async () => {
      const redraft = b.dataset.act === 'gelato-redraft';
      const draft = b.dataset.act === 'gelato-draft' || redraft;
      if (!draft && !confirmInline(tr)) return;
      b.disabled = true;
      try { const r = await api('POST', `/api/admin/zamowienia/${tr.dataset.id}/gelato`, { draft, force: redraft }); flash(draft ? 'Szkic jest w Gelato – sprawdź podgląd w ich panelu.' : 'Zamówienie poszło do druku.'); viewZamowienia(el); }
      catch (err) { flash(err.message, 'err'); b.disabled = false; }
    }));
  });
}

async function viewWiadomosci(el) {
  const list = await api('GET', '/api/admin/wiadomosci');
  el.innerHTML = list.length ? list.map((m) => `<article class="card msg" data-id="${esc(m.id)}">
    <header><div><strong>${esc(m.name)}</strong> · <a href="mailto:${esc(m.email)}?subject=${encodeURIComponent(`Re: ${m.topic || 'Wiadomość'} – PatternTo`)}">${esc(m.email)}</a><br>
      <span class="small">${date(m.created_at)} · ${esc(m.topic || '')}${m.order_number ? ` · zamówienie ${esc(m.order_number)}` : ''}</span></div>
      ${sel(MSG_STATUS, m.status, 'data-act="status"')}</header>
    <p class="msg-body">${esc(m.body)}</p>
    <div class="row-gap"><textarea data-act="note" rows="2" placeholder="Notatka (widzi tylko admin)">${esc(m.admin_note || '')}</textarea>
    <button class="s-btn s-btn-primary" type="button" data-act="open">Rozmowa i odpowiedź</button>
    <button class="s-btn danger" type="button" data-act="del">Usuń</button></div>
    <div class="thread-box" hidden></div></article>`).join('') : '<p class="small">Brak wiadomości.</p>';
  el.querySelectorAll('.msg').forEach((m) => {
    const id = m.dataset.id;
    m.querySelector('[data-act=status]').addEventListener('change', async (e) => { await api('PATCH', `/api/admin/wiadomosci/${id}`, { status: e.target.value }); flash('Zapisano.'); });
    m.querySelector('[data-act=note]').addEventListener('change', async (e) => { await api('PATCH', `/api/admin/wiadomosci/${id}`, { admin_note: e.target.value }); flash('Zapisano notatkę.'); });
    m.querySelector('[data-act=del]').addEventListener('click', async () => { if (!confirmInline(m)) return; await api('DELETE', `/api/admin/wiadomosci/${id}`); flash('Usunięto wiadomość.'); viewWiadomosci(el); });
    m.querySelector('[data-act=open]').addEventListener('click', () => openThread(m, id));
  });
}

async function openThread(card, id) {
  const box = card.querySelector('.thread-box');
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<p class="small">Wczytuję rozmowę…</p>';
  const t = await api('GET', `/api/admin/wiadomosci/${id}`);
  const b = (who, body, at, mine) => `<div class="bubble ${mine ? 'mine' : 'theirs'}"><div class="who">${esc(who)} · ${date(at)}</div><div class="txt">${esc(body)}</div></div>`;
  box.innerHTML = `<div class="bubbles">${(t.replies || []).map((r) => b(r.author === 'admin' ? 'Ty (PatternTo)' : t.name, r.body, r.created_at, r.author === 'admin')).join('') || '<p class="small">Jeszcze nie odpowiedziałeś.</p>'}</div>
    <form class="form" style="max-width:none"><label>Twoja odpowiedź <span class="opt">(klient dostanie ją mailem z linkiem do rozmowy)</span><textarea name="body" required maxlength="5000"></textarea></label>
    <button class="s-btn s-btn-primary" type="submit">Wyślij odpowiedź</button></form>`;
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = e.target.body.value.trim();
    if (body.length < 2) return;
    e.target.querySelector('button').disabled = true;
    try {
      const r = await api('POST', `/api/admin/wiadomosci/${id}/odpowiedz`, { body });
      flash(r.warning || 'Odpowiedź wysłana mailem.', r.warning ? 'err' : 'ok');
      box.hidden = true;
      openThread(card, id);
    } catch (err) { flash(err.message, 'err'); e.target.querySelector('button').disabled = false; }
  });
}
// Potwierdzenie bez okienek przeglądarki: pierwszy klik zmienia napis, drugi usuwa
function confirmInline(scope) {
  const b = scope.querySelector('[data-act=del]');
  if (b.dataset.sure) return true;
  b.dataset.sure = '1';
  b.textContent = 'Kliknij ponownie, aby usunąć';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'Usuń'; }, 4000);
  return false;
}

// ── Gotowe okładki: pełny przód okładki przypisany do kraju ─────────────────
// Klient po wybraniu kraju widzi je na stronie /okladka i wybiera jedną albo robi własną.
async function averageColor(file) {
  try {
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas'); c.width = 24; c.height = 32;
    const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, 24, 32);
    // średni kolor lewej krawędzi (przy grzbiecie) – na tył i grzbiet
    const d = x.getImageData(0, 0, 3, 32).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return '#' + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('');
  } catch { return '#EADFD5'; }
}
async function viewGotowe(el) {
  const list = await api('GET', '/api/admin/gotowe-okladki');
  const C = window.PT.COUNTRIES;
  const opts = Object.entries(C).sort((a, b) => a[1].localeCompare(b[1], 'pl')).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('');
  const byC = {};
  list.forEach((c) => { (byC[c.country] = byC[c.country] || []).push(c); });
  el.innerHTML = `<div class="card" style="margin-bottom:20px">
    <h2 style="margin-top:0;font-size:20px">Dodaj gotową okładkę</h2>
    <p><strong>Najlepiej:</strong> zaprojektuj okładkę w <a href="/edytor">edytorze</a> (wzór, grafiki, napisy) i kliknij tam „Zapisz jako gotową okładkę” na dole panelu okładki. Wtedy klient może zmienić każdy element. Poniżej możesz też wgrać okładkę jako jeden obrazek – wtedy da się zmienić tylko napis.</p>
    <p class="small">Plik to cały <strong>przód okładki</strong> razem ze spadem: proporcje 236 × 326 mm, najlepiej min. <strong>1860 × 2570 px</strong> (PNG lub JPG). Ważne rzeczy trzymaj min. 25 mm od górnej, dolnej i prawej krawędzi – tam okładka zawija się na tekturę. Lewa krawędź to grzbiet.</p>
    <form class="form" id="readyForm" style="max-width:640px">
      <label>Kraj<select name="country" required><option value="">– wybierz –</option>${opts}</select></label>
      <label>Nazwa <span class="opt">(widzi ją klient, np. „Błękitne wybrzeże”)</span><input name="name" maxlength="80"></label>
      <label class="check" style="font-weight:400"><input type="checkbox" name="hasTitle"> Na obrazku jest już nazwa kraju (wtedy nie dodajemy napisu w edytorze)</label>
      <label>Kolor tyłu i grzbietu <span class="opt">(dobierze się sam z obrazka, możesz zmienić)</span><input name="bg" type="color" value="#EADFD5" style="height:44px;padding:4px"></label>
      <label>Plik<input name="file" type="file" accept="image/png,image/jpeg,image/webp" required></label>
      <button class="s-btn s-btn-primary" type="submit">Dodaj okładkę</button>
    </form></div>
    ${Object.keys(byC).length ? Object.entries(byC).sort((a, b) => (C[a[0]] || ' ' + a[0]).localeCompare(C[b[0]] || ' ' + b[0], 'pl')).map(([k, items]) => `<section class="card" style="margin-bottom:16px"><h2 style="margin-top:0;font-size:20px">${esc(C[k] || (k === '*' ? 'Wszystkie kraje' : k))} <span class="small">(${items.length})</span></h2>
      <div class="ready-grid">${items.map((c) => `<figure data-id="${esc(c.id)}" class="${c.active === false ? 'off' : ''}"><img src="${esc(c.url)}" alt="" loading="lazy" style="background:${esc(c.bg)}">
        <figcaption><input value="${esc(c.name)}" data-f="name" aria-label="Nazwa okładki">
        <label class="check"><input type="checkbox" data-f="active" ${c.active !== false ? 'checked' : ''}> widoczna</label>
        <label class="check"><input type="checkbox" data-f="hasTitle" ${c.hasTitle ? 'checked' : ''}> ma nazwę kraju</label>
        <button type="button" class="linklike" data-act="del">Usuń</button></figcaption></figure>`).join('')}</div></section>`).join('') : '<p class="small">Nie ma jeszcze gotowych okładek. Dopóki kraj nie ma żadnej, klient od razu przechodzi do edytora.</p>'}`;
  const form = el.querySelector('#readyForm');
  form.file.addEventListener('change', async () => { const f = form.file.files[0]; if (f) form.bg.value = await averageColor(f); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.file.files[0];
    if (!form.country.value || !f) { flash('Wybierz kraj i plik.', 'err'); return; }
    form.querySelector('button').disabled = true;
    const q = new URLSearchParams({ kraj: form.country.value, nazwa: form.name.value.trim(), tlo: form.bg.value, maNazwe: form.hasTitle.checked ? '1' : '0' });
    try {
      if (OFFLINE) await api('POST', '/api/admin/gotowe-okladki', { country: form.country.value, name: form.name.value || 'Okładka', url: URL.createObjectURL(f), bg: form.bg.value, hasTitle: form.hasTitle.checked });
      else await api('POST', `/api/admin/gotowe-okladki?${q}`, null, f);
      flash('Dodano okładkę.'); viewGotowe(el);
    } catch (err) { flash(err.message, 'err'); form.querySelector('button').disabled = false; }
  });
  el.querySelectorAll('figure[data-id]').forEach((fig) => {
    const id = fig.dataset.id;
    fig.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('change', async () => {
      const v = inp.type === 'checkbox' ? inp.checked : inp.value;
      try { await api('PATCH', `/api/admin/gotowe-okladki/${id}`, { [inp.dataset.f]: v }); flash('Zapisano.'); fig.classList.toggle('off', inp.dataset.f === 'active' ? !v : fig.classList.contains('off')); } catch (err) { flash(err.message, 'err'); }
    }));
    fig.querySelector('[data-act=del]').addEventListener('click', async () => {
      if (!confirmInline(fig)) return;
      await api('DELETE', `/api/admin/gotowe-okladki/${id}`); flash('Usunięto okładkę.'); viewGotowe(el);
    });
  });
}

async function viewZapisy(el) {
  let list = [];
  if (OFFLINE) list = [{ email: 'ania@przyklad.pl', at: new Date().toISOString() }];
  else { const r = await fetch('/api/wkrotce/lista'); list = r.ok ? await r.json() : []; }
  el.innerHTML = `<div class="card"><h2 style="margin-top:0;font-size:20px">Zapisani na powiadomienie o otwarciu (${list.length})</h2>
    <p class="small">Osoby ze strony „Wkrótce otwarcie”. W dniu startu wyślij im jednego maila (np. z kodem rabatowym), a potem usuń listę – tak obiecuje strona.</p>
    ${list.length ? `<textarea readonly style="width:100%;min-height:120px;font:inherit;padding:10px;border:1px solid var(--line-2);border-radius:10px">${esc(list.map((x) => x.email).join(', '))}</textarea>
    <div class="table-wrap" style="margin-top:12px"><table class="admin-table"><thead><tr><th>E-mail</th><th>Zapis</th></tr></thead><tbody>${list.map((x) => `<tr><td>${esc(x.email)}</td><td>${date(x.at)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Na razie nikt się nie zapisał.</p>'}</div>`;
}

async function viewMedia(el) {
  const kinds = [['wzory', 'Wzory okładki', 'Powtarzają się jak kafelki na tle okładki. Najlepiej bezszwowy kafelek PNG (ok. 1500 × 1500 px) lub SVG, jednokolorowy na przezroczystym tle – kolor wybiera się w edytorze.'], ['okladki', 'Grafiki na okładkę', 'Np. brzoskwinia, choinka. PNG z przezroczystym tłem, min. 1500 px po dłuższym boku. W edytorze klient doda je w panelu okładki, przesunie i zmieni rozmiar.']];
  const data = await Promise.all(kinds.map(([k]) => api('GET', `/api/admin/media/${k}`)));
  el.innerHTML = kinds.map(([k, title, tip], i) => `<section class="card" data-kind="${k}" style="margin-bottom:20px">
    <h2 style="margin-top:0;font-size:20px">${title}</h2><p class="small">${tip} Pliki wgrane tutaj od razu pojawiają się w edytorze.</p>
    <label class="s-btn s-btn-primary" style="width:max-content">Wgraj pliki<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple class="sr-only"></label>
    <div class="media-grid">${data[i].map((m) => `<figure data-name="${esc(m.name)}"><img src="${esc(m.preview || (window.PT_MEDIA ? window.PT_MEDIA[k]?.[m.name] : `/assets/${k}/${encodeURIComponent(m.name)}`) || '')}" alt="" loading="lazy">
      <figcaption>${esc(m.name)}<br>${m.source === 'panel' ? '<button type="button" class="linklike" data-act="del">Usuń</button>' : '<span class="small">z repozytorium</span>'}</figcaption></figure>`).join('') || '<p class="small">Brak plików.</p>'}</div></section>`).join('');
  el.querySelectorAll('section[data-kind]').forEach((sec) => {
    const kind = sec.dataset.kind;
    const grid = sec.querySelector('.media-grid');
    // Pasek narzędzi: duplikaty, zaznaczanie, usuwanie wielu naraz
    const bar = document.createElement('div');
    bar.className = 'row-gap'; bar.style.margin = '12px 0';
    bar.innerHTML = `<span class="small" data-status></span>
      <button type="button" class="s-btn" data-act="dupes">Usuń duplikaty</button>
      <button type="button" class="s-btn" data-act="all">Zaznacz wszystkie</button>
      <button type="button" class="s-btn danger" data-act="bulk" disabled>Usuń zaznaczone (0)</button>`;
    grid.before(bar);
    const status = bar.querySelector('[data-status]');
    const bulkBtn = bar.querySelector('[data-act=bulk]');
    grid.querySelectorAll('figure[data-name]').forEach((fig) => {
      if (!fig.querySelector('[data-act=del]')) return; // pliki z repozytorium – bez zaznaczania
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.pick = '1'; cb.setAttribute('aria-label', `Zaznacz ${fig.dataset.name}`);
      fig.querySelector('figcaption').prepend(cb);
    });
    const picked = () => [...grid.querySelectorAll('input[data-pick]:checked')].map((c) => c.closest('figure'));
    const refreshBulk = () => { const n = picked().length; bulkBtn.disabled = !n; bulkBtn.textContent = `Usuń zaznaczone (${n})`; delete bulkBtn.dataset.sure; };
    grid.addEventListener('change', (e) => { if (e.target.dataset.pick) refreshBulk(); });
    const removeFigs = (figs) => { figs.forEach((f) => f.remove()); refreshBulk(); };

    bar.querySelector('[data-act=all]').addEventListener('click', () => {
      const boxes = [...grid.querySelectorAll('input[data-pick]')];
      const on = boxes.some((b) => !b.checked);
      boxes.forEach((b) => { b.checked = on; });
      refreshBulk();
    });
    bulkBtn.addEventListener('click', async () => {
      const figs = picked();
      if (!bulkBtn.dataset.sure) { bulkBtn.dataset.sure = '1'; bulkBtn.textContent = `Kliknij ponownie, aby usunąć ${figs.length}`; setTimeout(refreshBulk, 4000); return; }
      bulkBtn.disabled = true;
      const names = figs.map((f) => f.dataset.name);
      try {
        if (OFFLINE) for (const n of names) await api('DELETE', `/api/admin/media/${kind}/${encodeURIComponent(n)}`);
        else await api('POST', `/api/admin/media/${kind}/usun`, { names });
        removeFigs(figs); flash(`Usunięto ${names.length} plik(i).`);
      } catch (err) { flash(err.message, 'err'); refreshBulk(); }
    });
    bar.querySelector('[data-act=dupes]').addEventListener('click', async (e) => {
      if (OFFLINE) { flash('W podglądzie bez serwera to nie działa.', 'err'); return; }
      e.target.disabled = true; status.textContent = 'Szukam duplikatów…';
      try {
        const r = await api('POST', `/api/admin/media/${kind}/duplikaty`);
        const gone = new Set(r.names || []);
        removeFigs([...grid.querySelectorAll('figure[data-name]')].filter((f) => gone.has(f.dataset.name)));
        flash(r.removed ? `Usunięto ${r.removed} duplikat(y).` : 'Nie ma duplikatów.');
      } catch (err) { flash(err.message, 'err'); }
      status.textContent = ''; e.target.disabled = false;
    });

    const input = sec.querySelector('input[type=file]');
    const label = input.closest('label');
    input.addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      input.disabled = true; label.style.opacity = '.5'; label.style.pointerEvents = 'none';
      let done = 0, dup = 0, failed = 0;
      status.textContent = `Wgrywam 0 / ${files.length}…`;
      const queue = [...files];
      const worker = async () => {
        for (let f = queue.shift(); f; f = queue.shift()) {
          try {
            const r = OFFLINE ? await api('POST', `/api/admin/media/${kind}`, { name: f.name, preview: URL.createObjectURL(f) }) : await api('POST', `/api/admin/media/${kind}`, null, f);
            if (r.duplicate) dup++;
          } catch { failed++; }
          status.textContent = `Wgrywam ${++done} / ${files.length}…`;
        }
      };
      await Promise.all([worker(), worker(), worker()]); // 3 pliki naraz
      flash(`Wgrano ${done - dup - failed} plik(i).${dup ? ` Pominięto ${dup} – już były wgrane.` : ''}${failed ? ` Błąd przy ${failed} (max 15 MB).` : ''}`, failed ? 'err' : 'ok');
      viewMedia(el);
    });
    sec.querySelectorAll('[data-act=del]').forEach((b) => b.addEventListener('click', async () => {
      const fig = b.closest('figure');
      fig.style.opacity = '.4';
      try { await api('DELETE', `/api/admin/media/${kind}/${encodeURIComponent(fig.dataset.name)}`); removeFigs([fig]); flash('Usunięto plik.'); }
      catch (err) { fig.style.opacity = ''; flash(err.message, 'err'); }
    }));
  });
}

async function viewUzytkownicy(el) {
  const list = await api('GET', '/api/admin/uzytkownicy');
  const me = await api('GET', '/api/admin/me');
  el.innerHTML = `<div class="table-wrap"><table class="admin-table"><thead><tr><th>E-mail</th><th>Imię</th><th>Konto od</th><th>Administrator</th></tr></thead><tbody>
    ${list.map((u) => `<tr data-id="${esc(u.id)}"><td><a href="mailto:${esc(u.email)}">${esc(u.email)}</a></td><td>${esc(u.full_name || '–')}</td><td>${date(u.created_at)}</td>
    <td><label class="check"><input type="checkbox" ${u.is_admin ? 'checked' : ''} ${u.id === me.id ? 'disabled' : ''}> ${u.id === me.id ? 'to Ty' : 'admin'}</label></td></tr>`).join('')}
  </tbody></table></div>`;
  el.querySelectorAll('tr[data-id] input[type=checkbox]').forEach((c) => c.addEventListener('change', async (e) => {
    try { await api('PATCH', `/api/admin/uzytkownicy/${e.target.closest('tr').dataset.id}`, { is_admin: e.target.checked }); flash(e.target.checked ? 'Nadano uprawnienia admina.' : 'Odebrano uprawnienia admina.'); }
    catch (err) { flash(err.message, 'err'); e.target.checked = !e.target.checked; }
  }));
}

async function viewCeny(el) {
  const p = await api('GET', '/api/admin/ceny');
  const calc = (pages, b, s) => b + Math.max(0, (pages - 30) / 2) * s;
  const table = (b, s, ship) => [30, 40, 50, 60, 80, 100].map((n) => `<tr><td>${n} stron</td><td>${zl(calc(n, b, s))}</td><td>${zl(calc(n, b, s) + ship)}</td></tr>`).join('');
  el.innerHTML = `<div class="two-col"><form class="form card" id="pricesForm" style="max-width:none"><h2 style="margin:0;font-size:20px">Cennik albumów</h2>
    <label>Cena za 30 stron (zł)<input name="basePLN" type="number" step="0.01" min="1" value="${p.basePLN}" required></label>
    <label>Dopłata za każde kolejne 2 strony (zł)<input name="perTwoPagesPLN" type="number" step="0.01" min="0" value="${p.perTwoPagesPLN}" required></label>
    <label>Koszt dostawy (zł)<input name="shippingPLN" type="number" step="0.01" min="0" value="${p.shippingPLN}" required></label>
    <button class="s-btn s-btn-primary" type="submit">Zapisz cennik</button></form>
    <div class="card"><h2 style="margin-top:0;font-size:20px">Podgląd cen</h2><table class="admin-table"><thead><tr><th>Album</th><th>Cena</th><th>Z dostawą</th></tr></thead><tbody id="priceTable">${table(p.basePLN, p.perTwoPagesPLN, p.shippingPLN)}</tbody></table></div></div>`;
  const form = el.querySelector('#pricesForm');
  form.addEventListener('input', () => { const d = Object.fromEntries(new FormData(form)); el.querySelector('#priceTable').innerHTML = table(+d.basePLN || 0, +d.perTwoPagesPLN || 0, +d.shippingPLN || 0); });
  form.addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/admin/ceny', Object.fromEntries(new FormData(form))); flash('Zapisano cennik – ceny na stronie już się zmieniły.'); } catch (err) { flash(err.message, 'err'); } });

  // ── Kalkulator: ile album kosztuje nas w Gelato i jaka cena wychodzi „na lekki plus” ──
  const calcBox = document.createElement('div');
  calcBox.className = 'card'; calcBox.style.marginTop = '22px';
  calcBox.innerHTML = `<h2 style="margin-top:0;font-size:20px">Ile to nas kosztuje (Gelato: druk + wysyłka do Polski)</h2>
    <p class="small">Serwer pyta Gelato o aktualną wycenę dla 30–100 stron (nic nie jest zamawiane). Do kosztu doliczamy prowizję za płatność i Wasz zarobek na sztuce.</p>
    <div class="form" style="max-width:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;align-items:end">
      <label>Prowizja płatności (%)<input id="feePct" type="number" step="0.1" min="0" value="1.5"></label>
      <label>Prowizja stała (zł)<input id="feeFix" type="number" step="0.1" min="0" value="1"></label>
      <label>Zarobek na albumie (zł)<input id="margin" type="number" step="1" min="0" value="5"></label>
      <label class="check" style="margin-bottom:10px"><input id="vat" type="checkbox" checked> doliczać VAT 23% do ceny Gelato</label>
      <button type="button" class="s-btn s-btn-primary" id="quoteBtn">Sprawdź koszt w Gelato</button>
    </div>
    <div id="quoteOut" style="margin-top:14px"></div>`;
  el.append(calcBox);
  let quotes = null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const renderQuote = () => {
    if (!quotes) return;
    const pct = (+calcBox.querySelector('#feePct').value || 0) / 100, fix = +calcBox.querySelector('#feeFix').value || 0;
    const margin = +calcBox.querySelector('#margin').value || 0, vat = calcBox.querySelector('#vat').checked ? 1.23 : 1;
    const d = Object.fromEntries(new FormData(form));
    const ok = quotes.filter((q) => !q.error && Number.isFinite(q.product));
    if (!ok.length) { calcBox.querySelector('#quoteOut').innerHTML = `<p class="small" style="color:#b3261e">${esc(quotes.map((q) => q.error).filter(Boolean)[0] || 'Gelato nie zwróciło ceny.')}</p>`; return; }
    const rows = ok.map((q) => {
      const ship = (q.shipping.find((m) => m.type === 'normal') || q.shipping[0] || { price: 0 });
      const cost = (q.product + ship.price) * vat;
      const minPrice = (cost + margin + fix) / (1 - pct);          // cena, przy której po prowizji zostaje „margin” zł
      const now = calc(q.pages, +d.basePLN || 0, +d.perTwoPagesPLN || 0) + (+d.shippingPLN || 0);
      const profit = now - now * pct - fix - cost;
      return { ...q, ship, cost, minPrice, now, profit };
    });
    // Propozycja: cena za 30 stron = próg dla 30, dopłata za 2 strony tak, żeby każda długość była nad progiem
    const b30 = rows.find((r) => r.pages === 30) || rows[0];
    const base = Math.ceil(b30.minPrice);
    const per2 = Math.ceil(Math.max(0, ...rows.filter((r) => r.pages > 30).map((r) => (r.minPrice - base) / ((r.pages - 30) / 2))) * 2) / 2;
    const zlx = (v) => `${r2(v).toFixed(2).replace('.', ',')} zł`;
    calcBox.querySelector('#quoteOut').innerHTML = `<table class="admin-table"><thead><tr><th>Album</th><th>Druk</th><th>Wysyłka</th><th>Koszt${vat > 1 ? ' z VAT' : ''}</th><th>Cena minimalna</th><th>Wasza cena teraz</th><th>Zostaje Wam</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${r.pages} stron</td><td>${zlx(r.product)}</td><td>${zlx(r.ship.price)}<br><span class="small">${esc(r.ship.name || r.ship.type || '')}${r.ship.days?.[0] ? `, ${r.ship.days[0]}–${r.ship.days[1]} dni` : ''}</span></td><td>${zlx(r.cost)}</td><td>${zlx(r.minPrice)}</td><td>${zlx(r.now)}</td><td style="color:${r.profit < 0 ? '#b3261e' : '#2e7d32'};font-weight:700">${zlx(r.profit)}</td></tr>`).join('')}
      </tbody></table>
      <p class="small">Druk w: ${esc(ok[0].fulfillmentCountry || '?')}. „Cena minimalna” = koszt + prowizja + ${zlx(margin)} zarobku. Wysyłka wliczona w cenę albumu (dostawa dla klienta 0 zł).</p>
      <p><strong>Propozycja:</strong> ${base} zł za 30 stron, +${String(per2).replace('.', ',')} zł za każde 2 strony, dostawa 0 zł.
      <button type="button" class="s-btn" id="useQuote" style="margin-left:8px">Wstaw do cennika</button></p>`;
    calcBox.querySelector('#useQuote').onclick = () => {
      form.basePLN.value = base; form.perTwoPagesPLN.value = per2; form.shippingPLN.value = 0;
      form.dispatchEvent(new Event('input')); renderQuote(); flash('Wstawiono propozycję – sprawdź i kliknij „Zapisz cennik”.');
    };
  };
  calcBox.querySelectorAll('input').forEach((i) => i.addEventListener('input', renderQuote));
  form.addEventListener('input', renderQuote);
  calcBox.querySelector('#quoteBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Pytam Gelato…';
    try { quotes = (await api('GET', '/api/admin/gelato-wycena')).quotes; renderQuote(); }
    catch (err) { flash(err.message, 'err'); }
    btn.disabled = false; btn.textContent = 'Sprawdź ponownie';
  });
}

async function viewRabaty(el) {
  const list = await api('GET', '/api/admin/rabaty');
  el.innerHTML = `<div class="two-col"><form class="form card" id="codeForm" style="max-width:none"><h2 style="margin:0;font-size:20px">Nowy kod</h2>
    <label>Kod<input name="code" required maxlength="40" placeholder="np. LATO2027" style="text-transform:uppercase"></label>
    <label>Rabat w %<span class="opt">albo kwota poniżej</span><input name="percent" type="number" min="1" max="90"></label>
    <label>Rabat kwotowy (zł)<input name="amountPLN" type="number" min="1" step="0.01"></label>
    <label>albo: drugi album −% <span class="opt">(tańszy z każdej pary albumów)</span><input name="secondPercent" type="number" min="1" max="100" placeholder="np. 20"></label>
    <label>Od ilu albumów w koszyku <span class="opt">(puste = od 1; drugi album − zawsze od 2)</span><input name="minItems" type="number" min="1" max="10"></label>
    <label>Limit użyć <span class="opt">(puste = bez limitu)</span><input name="maxUses" type="number" min="1"></label>
    <label>Ważny do <span class="opt">(opcjonalnie)</span><input name="validUntil" type="date"></label>
    <label>Notatka <span class="opt">(opcjonalnie)</span><input name="note" maxlength="200"></label>
    <button class="s-btn s-btn-primary" type="submit">Dodaj kod</button></form>
    <div class="card"><h2 style="margin-top:0;font-size:20px">Kody</h2>${list.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>Kod</th><th>Rabat</th><th>Użycia</th><th>Ważny do</th><th>Aktywny</th><th></th></tr></thead><tbody>
    ${list.map((c) => `<tr data-code="${esc(c.code)}"><td><strong>${esc(c.code)}</strong>${c.note ? `<br><span class="small">${esc(c.note)}</span>` : ''}</td><td>${c.second_percent ? `drugi album −${c.second_percent}%` : c.percent ? `${c.percent}%` : zl(c.amount_grosze / 100)}${c.min_items > 1 && !c.second_percent ? `<br><span class="small">od ${c.min_items} albumów</span>` : ''}</td>
      <td>${c.used}${c.max_uses ? ` / ${c.max_uses}` : ''}</td><td>${c.valid_until || '–'}</td>
      <td><input type="checkbox" data-act="active" ${c.active ? 'checked' : ''} aria-label="Aktywny"></td><td><button type="button" class="linklike" data-act="del">Usuń</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="small">Brak kodów.</p>'}</div></div>`;
  const form = el.querySelector('#codeForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/admin/rabaty', Object.fromEntries(new FormData(form))); flash('Dodano kod.'); viewRabaty(el); } catch (err) { flash(err.message, 'err'); }
  });
  el.querySelectorAll('tr[data-code]').forEach((tr) => {
    const code = encodeURIComponent(tr.dataset.code);
    tr.querySelector('[data-act=active]').addEventListener('change', async (e) => { await api('PATCH', `/api/admin/rabaty/${code}`, { active: e.target.checked }); flash('Zapisano.'); });
    tr.querySelector('[data-act=del]').addEventListener('click', async () => { if (!confirmInline(tr)) return; await api('DELETE', `/api/admin/rabaty/${code}`); flash('Usunięto kod.'); viewRabaty(el); });
  });
}

const VIEWS = { zapisy: viewZapisy, gotowe: viewGotowe, pulpit: viewPulpit, zamowienia: viewZamowienia, wiadomosci: viewWiadomosci, media: viewMedia, uzytkownicy: viewUzytkownicy, ceny: viewCeny, rabaty: viewRabaty };
// Dodatkowe działy jak w Aktach: Statystyki, Ewidencja, Maile, Newsletter, Kody QR (store/admin-growth.js)
const EXTRA = window.PT_ADMIN_EXTRA || { views: {} };
const ctx = { api, flash, esc, zl, date, OFFLINE, confirmInline, show: (n) => show(n) };
Object.entries(EXTRA.views).forEach(([k, fn]) => { VIEWS[k] = (el) => fn(el, ctx); });

async function show(name) {
  section = name;
  root.querySelectorAll('.admin-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.s === name)));
  const el = root.querySelector('#adminBody');
  el.innerHTML = '<p class="small">Wczytuję…</p>';
  try { await VIEWS[name](el); } catch (err) { el.innerHTML = `<div class="form-msg err">${esc(err.message)}</div>`; }
}

async function render() {
  document.title = 'Panel admina – PatternTo';
  const cfg = await window.PT.getConfig();
  if (!OFFLINE) {
    if (!cfg.authReady) { root.innerHTML = '<h1>Panel admina</h1><div class="form-msg info">Panel będzie dostępny po podłączeniu bazy danych (Supabase).</div>'; return; }
    const session = await window.PT.getSession();
    if (!session) { go(`/logowanie?next=${encodeURIComponent('/admin')}`); return; }
    try { await api('GET', '/api/admin/me'); } catch (err) {
      root.innerHTML = err.status === 404 ? '<h1>Nie znaleziono strony</h1><p><a href="/">Wróć na stronę główną</a></p>' : `<h1>Panel admina</h1><div class="form-msg err">${esc(err.message)}</div>`;
      return;
    }
  }
  try { if (!OFFLINE && !document.cookie.split('; ').includes('pt_nie_licz=1')) document.cookie = `pt_nie_licz=1; Path=/; Max-Age=${60 * 60 * 24 * 400}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; } catch { /* bez znaczenia */ }
  root.innerHTML = `<div class="admin-head"><h1>Panel admina</h1>${OFFLINE ? '<span class="badge">Podgląd z przykładowymi danymi</span>' : ''}</div>
    <div class="admin-tabs" role="tablist">${SECTIONS.map(([k, n]) => `<button type="button" role="tab" data-s="${k}" aria-selected="false">${n}</button>`).join('')}</div>
    <div id="adminFlash" role="status" aria-live="polite"></div>
    <div id="adminBody"></div>`;
  root.querySelectorAll('.admin-tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.s)));
  show(section);
}

window.PTAdmin = { render };
render();
})();
