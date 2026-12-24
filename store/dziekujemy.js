/* PatternTo – strona po płatności: status zamówienia, wyczyszczenie koszyka */
(() => {
'use strict';
const { COUNTRIES, esc, formatPrice, cart } = window.PT;
const root = document.getElementById('thanksRoot');
const sid = new URLSearchParams(location.search).get('session_id') || '';
let tries = 0;

async function check() {
  tries++;
  const r = await fetch(`/api/zamowienie/status?session_id=${encodeURIComponent(sid)}`).catch(() => null);
  const o = r && r.ok ? await r.json() : null;
  if (!o) { root.innerHTML = '<h1>Nie znaleźliśmy zamówienia</h1><p class="lead">Jeśli płatność się udała, potwierdzenie przyjdzie mailem. W razie wątpliwości <a href="/kontakt">napisz do nas</a>.</p>'; return; }
  if (!o.paid) {
    if (tries < 10) { root.innerHTML = '<h1>Czekamy na potwierdzenie płatności…</h1><p class="lead">Przy BLIK-u i przelewach bank potrzebuje czasem kilkudziesięciu sekund.</p>'; setTimeout(check, 3000); return; }
    root.innerHTML = '<h1>Płatność jeszcze się nie potwierdziła</h1><p class="lead">Gdy tylko bank ją potwierdzi, wyślemy maila z potwierdzeniem zamówienia. Nie musisz płacić drugi raz.</p>';
    return;
  }
  // Zamówione albumy znikają z koszyka
  const ordered = new Set(o.items.map((i) => `${i.dest}-${i.pages}`));
  cart.set(cart.get().filter((it) => !ordered.has(`${it.dest}-${it.pages}`)));
  window.PT.updateCartBadge();
  root.innerHTML = `<p class="hand" style="font-size:30px;color:var(--accent-deep);margin:0">Dziękujemy!</p>
    <h1>Zamówienie przyjęte</h1>
    <p class="order-no">Nr ${esc(o.number)}</p>
    <p class="lead">Płatność została zaakceptowana. Potwierdzenie wysłaliśmy na <strong>${esc(o.email)}</strong>. Album trafia teraz do druku – numer przesyłki dostaniesz mailem, gdy zostanie nadany.</p>
    <div class="card" style="margin:22px 0"><ul style="margin:0;padding-left:20px;line-height:1.8">${o.items.map((i) => `<li>${esc(i.title || `Album ${COUNTRIES[i.dest] || i.dest}`)}, ${i.pages} stron</li>`).join('')}</ul>
    <p style="margin:12px 0 0"><strong>Razem: ${formatPrice(o.total_grosze / 100)}</strong></p></div>
    <p><a class="s-btn s-btn-primary" href="/">Wróć na stronę główną</a></p>
    ${localStorage.getItem('pt-newsletter') ? '' : '<div class="card nl-card" data-newsletter="po-zakupie"></div>'}`;
  try { localStorage.removeItem('pt-kod'); } catch { /* trudno */ }
  window.PT.fillNewsletter?.(root);
}
if (!sid) root.innerHTML = '<h1>Brak numeru zamówienia</h1><p class="lead"><a href="/">Wróć na stronę główną</a></p>';
else check();
})();
