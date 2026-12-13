/* PatternTo – potwierdzenie zapisu do newslettera (kod „drugi album −X%”) i wypis */
(() => {
'use strict';
const { esc } = window.PT;
const root = document.getElementById('nlRoot');
const token = new URLSearchParams(location.search).get('token') || '';
const post = (url) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }));
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });

async function confirmPage() {
  const { ok, j } = await post('/api/newsletter/potwierdz');
  if (!ok) {
    root.innerHTML = `<h1>Link jest nieprawidłowy</h1><p class="lead">${esc(j.error || 'Link mógł zostać skopiowany niecały.')} Zapisz się ponownie w stopce strony – wyślemy nowy.</p><p><a class="s-btn s-btn-primary" href="/">Strona główna</a></p>`;
    return;
  }
  try { localStorage.setItem('pt-newsletter', String(Date.now())); localStorage.setItem('pt-kod', JSON.stringify({ code: j.code, at: Date.now() })); } catch { /* trudno */ }
  window.PT.track?.('newsletter-potwierdzony');
  root.innerHTML = `<p class="hand" style="font-size:30px;color:var(--accent-deep);margin:0">${j.just ? 'Gotowe!' : 'Witaj ponownie!'}</p>
    <h1>${j.just ? 'Zapis potwierdzony' : 'Twój kod powitalny'}</h1>
    <p class="lead">Przy zamówieniu dwóch albumów drugi jest o ${esc(j.percent)}% tańszy. Kod wysłaliśmy też mailem.</p>
    <div class="nl-code card"><span class="small">Twój kod · ważny do ${esc(day(j.until))}</span><strong>${esc(j.code)}</strong><span class="small">Wpisze się sam w koszyku – na tym urządzeniu nic nie musisz przepisywać.</span></div>
    <p><a class="s-btn s-btn-primary s-btn-big" href="/">Zaprojektuj album</a></p>`;
}

function unsubscribePage() {
  root.innerHTML = `<h1>Wypisać Cię z newslettera?</h1><p class="lead">Przestaniesz dostawać kierunek tygodnia i kody rabatowe.</p><p><button type="button" class="s-btn s-btn-primary" id="unsubBtn">Tak, wypisz mnie</button></p>`;
  document.getElementById('unsubBtn').addEventListener('click', async () => {
    const { ok, j } = await post('/api/newsletter/wypisz');
    root.innerHTML = ok && j.ok ? '<h1>Wypisano</h1><p class="lead">Nie wyślemy Ci więcej newslettera. Zawsze możesz zapisać się ponownie w stopce strony.</p>' : '<h1>Nie znaleźliśmy zapisu</h1><p class="lead">Link mógł zostać skopiowany niecały albo adres był już wypisany. W razie problemu <a href="/kontakt">napisz do nas</a>.</p>';
    try { localStorage.removeItem('pt-newsletter'); } catch { /* trudno */ }
  });
}
if (location.pathname.startsWith('/newsletter/wypisz')) unsubscribePage(); else confirmPage();
})();
