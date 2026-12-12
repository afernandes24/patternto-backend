/* PatternTo – strona „Wkrótce otwarcie”: zapis na maila i wejście hasłem */
(() => {
'use strict';
const msg = (el, type, text) => { el.innerHTML = ''; const d = document.createElement('div'); d.className = `form-msg ${type}`; d.textContent = text; el.append(d); };
const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Coś poszło nie tak. Spróbuj ponownie.');
  return j;
};
document.getElementById('privacyToggle').addEventListener('click', (e) => { e.preventDefault(); const p = document.getElementById('privacyText'); p.hidden = !p.hidden; });
const form = document.getElementById('soonForm');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = document.getElementById('soonMsg');
  if (!form.email.value.trim() || !form.email.checkValidity()) { msg(out, 'err', 'Podaj poprawny adres e-mail.'); return; }
  if (!form.zgoda.checked) { msg(out, 'err', 'Zaznacz zgodę, żebyśmy mogli napisać o otwarciu.'); return; }
  form.querySelector('button').disabled = true;
  try {
    await post('/api/wkrotce/zapis', { email: form.email.value.trim(), zgoda: true, website: form.website.value });
    form.reset();
    msg(out, 'ok', 'Zapisane! Napiszemy, gdy tylko otworzymy sklep.');
  } catch (err) { msg(out, 'err', err.message); }
  form.querySelector('button').disabled = false;
});
const pf = document.getElementById('passForm');
pf.addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = document.getElementById('passMsg');
  try { await post('/api/wkrotce/wejdz', { haslo: pf.haslo.value }); location.href = '/'; }
  catch (err) { msg(out, 'err', err.message); }
});
})();
