/* PatternTo – rozmowa klienta (link z maila: /wiadomosc/<token>) */
(() => {
'use strict';
const { esc } = window.PT;
const root = document.getElementById('threadRoot');
const token = () => (window.PT_ROUTE || location.pathname).split('/').filter(Boolean)[1] || '';
const when = (d) => new Date(d).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const bubble = (who, body, at, mine) => `<div class="bubble ${mine ? 'mine' : 'theirs'}"><div class="who">${esc(who)} · ${when(at)}</div><div class="txt">${esc(body)}</div></div>`;

async function render() {
  if (window.PT_OFFLINE_SITE) { root.innerHTML = '<h1>Rozmowa</h1><div class="form-msg info">Tu klient widzi rozmowę z Tobą i może odpisać. Działa po wdrożeniu strony.</div>'; return; }
  const res = await fetch(`/api/wiadomosc/${encodeURIComponent(token())}`);
  const t = await res.json().catch(() => ({}));
  if (!res.ok) { root.innerHTML = `<h1>Rozmowa</h1><div class="form-msg err">${esc(t.error || 'Nie znaleziono rozmowy.')}</div>`; return; }
  root.innerHTML = `<h1>${esc(t.topic || 'Twoja wiadomość')}</h1>
    <div class="bubbles">${bubble(t.name || 'Ty', t.body, t.created_at, true)}${t.replies.map((r) => bubble(r.author === 'admin' ? 'PatternTo' : (t.name || 'Ty'), r.body, r.created_at, r.author !== 'admin')).join('')}</div>
    <form class="form card" id="replyForm" style="max-width:none">
      <label>Twoja odpowiedź<textarea name="body" required maxlength="5000"></textarea></label>
      <div data-msg role="status" aria-live="polite"></div>
      <button class="s-btn s-btn-primary" type="submit">Wyślij</button>
    </form>`;
  const form = root.querySelector('#replyForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = form.querySelector('[data-msg]');
    const body = form.body.value.trim();
    if (body.length < 2) { out.innerHTML = '<div class="form-msg err">Wpisz treść wiadomości.</div>'; return; }
    form.querySelector('button').disabled = true;
    const r = await fetch(`/api/wiadomosc/${encodeURIComponent(token())}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) });
    const j = await r.json().catch(() => ({}));
    form.querySelector('button').disabled = false;
    if (!r.ok) { out.innerHTML = `<div class="form-msg err">${esc(j.error || 'Nie udało się wysłać.')}</div>`; return; }
    render();
  });
}
window.PTThread = { render };
render();
})();
