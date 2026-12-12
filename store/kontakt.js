/* PatternTo – formularz kontaktowy */
(() => {
'use strict';
const form = document.getElementById('contactForm');
const msg = document.getElementById('contactMsg');
const show = (type, text) => { msg.className = `form-msg ${type}`; msg.textContent = text; };

window.PT.getConfig().then((cfg) => {
  if (cfg.contactEmail) {
    const a = document.createElement('a');
    a.href = `mailto:${cfg.contactEmail}`;
    a.textContent = cfg.contactEmail;
    document.getElementById('contactEmail').replaceChildren(a);
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (!data.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email.trim()) || data.message.trim().length < 5) {
    show('err', 'Uzupełnij imię, poprawny e-mail i treść wiadomości.');
    return;
  }
  if (window.PT_OFFLINE_SITE) { show('info', 'To wersja podglądowa – formularz zadziała po wdrożeniu strony.'); return; }
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  try {
    const res = await fetch('/api/kontakt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Nie udało się wysłać. Spróbuj ponownie.');
    form.reset();
    show('ok', 'Dziękujemy! Wiadomość dotarła – odpowiemy e-mailem.');
  } catch (err) {
    show('err', err.message);
  } finally {
    btn.disabled = false;
  }
});
})();
