/* PatternTo – koszyk i przejście do płatności Stripe */
(() => {
'use strict';
const { COUNTRIES, price, formatPrice, cart, PRICE, COLLECTIONS = {} } = window.PT;
let discount = null; // { code, percent, amountPLN }
const $ = (s) => document.querySelector(s);

function render() {
  const items = cart.get();
  const list = $('#cartList');
  list.innerHTML = '';
  $('#cartSummary').hidden = !items.length;

  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'empty-cart';
    li.innerHTML = '<strong style="font-size:18px">Koszyk jest pusty</strong><span class="small">Zaprojektuj album, a potem kliknij w edytorze „Dodaj do koszyka”.</span><a class="s-btn s-btn-primary" href="/">Zaprojektuj album</a>';
    list.append(li);
  }

  items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = 'cart-item';
    const cover = document.createElement('div');
    cover.className = 'mini-cover';
    cover.style.background = it.color || '#E3A9A4';
    cover.setAttribute('aria-hidden', 'true');
    const src = it.thumbUrl && /^\/files\/album_[\w-]+\.jpg$/.test(it.thumbUrl) ? it.thumbUrl : (it.thumb && it.thumb.startsWith('data:image/') ? it.thumb : null);
    if (src) {
      // Prawdziwa okładka zaprojektowana w edytorze
      const img = document.createElement('img'); img.src = src; img.alt = '';
      img.onerror = () => { img.remove(); cover.classList.remove('has-thumb'); textCover(); };   // plik wygasł → zwykły prostokąt
      cover.classList.add('has-thumb'); cover.append(img);
    } else textCover();
    function textCover() {
      const b = document.createElement('b'); b.textContent = it.title || COUNTRIES[it.dest] || '';
      const tl = b.textContent.length; b.style.fontSize = tl > 12 ? '7px' : tl > 9 ? '9px' : tl > 7 ? '11px' : '13px';
      const y = document.createElement('span'); y.textContent = it.year || '';
      cover.append(b, y);
    }

    const info = document.createElement('div');
    info.className = 'cart-info';
    const t = document.createElement('strong');
    t.textContent = `Album ${(it.title || '').charAt(0) + (it.title || '').slice(1).toLowerCase()} ${it.year || ''}`.trim();
    const d = document.createElement('span');
    d.className = 'small';
    d.textContent = `${it.pages} stron, twarda oprawa 21 × 28 cm`;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const edit = document.createElement('a'); edit.href = '/edytor'; edit.textContent = 'Edytuj projekt';
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'linklike'; rm.textContent = 'Usuń';
    rm.addEventListener('click', () => { const all = cart.get(); all.splice(i, 1); cart.set(all); render(); });
    actions.append(edit, rm);
    if (!it.pdfFile) { const w = document.createElement('span'); w.className = 'small warn-line'; w.textContent = 'Otwórz projekt i kliknij „Dodaj do koszyka” jeszcze raz, żeby przygotować go do druku.'; actions.append(w); }
    info.append(t, d);
    if (it.collection && COLLECTIONS[it.collection]) { const cb = document.createElement('span'); cb.className = 'col-badge'; cb.textContent = `Kolekcja ${COLLECTIONS[it.collection].name}`; info.append(cb); }
    info.append(actions);

    const p = document.createElement('span');
    p.className = 'cart-price';
    p.textContent = formatPrice(price(it.pages));
    li.append(cover, info, p);
    list.append(li);
  });

  const sum = items.reduce((a, it) => a + price(it.pages), 0);
  let cut = 0;
  $('#codeHint') && ($('#codeHint').textContent = '');
  if (discount && items.length) {
    const need = discount.secondPercent ? Math.max(2, discount.minItems || 1) : (discount.minItems || 1);
    if (items.length < need) {
      if ($('#codeHint')) $('#codeHint').textContent = discount.secondPercent ? `Kod ${discount.code}: drugi album −${discount.secondPercent}%. Dodaj drugi album, a rabat naliczy się sam.` : `Kod ${discount.code} działa od ${need} albumów w koszyku.`;
    } else if (discount.secondPercent) {
      // co drugi album (tańszy z pary) −X%
      cut = items.map((it) => price(it.pages)).sort((x, y) => y - x).reduce((acc, v, i) => (i % 2 === 1 ? acc + Math.round(v * discount.secondPercent) / 100 : acc), 0);
    } else cut = discount.percent ? Math.round(sum * discount.percent) / 100 : discount.amountPLN;
    cut = Math.max(0, Math.min(sum - items.length, cut));
  }
  // Rabat za kolekcję: 2 albumy z jednej kolekcji −10%, 3+ −15%. Nie sumuje się z kodem – liczy się korzystniejszy.
  const groups = {};
  items.forEach((it) => { if (it.collection && COLLECTIONS[it.collection]) (groups[it.collection] = groups[it.collection] || []).push(it); });
  let colCut = 0; const colNames = [], colTips = [];
  Object.entries(groups).forEach(([k, l]) => {
    const pct = l.length >= 3 ? 15 : l.length === 2 ? 10 : 0;
    if (pct) { colCut += l.reduce((a, it) => a + Math.round(price(it.pages) * pct) / 100, 0); colNames.push(`${COLLECTIONS[k].name} −${pct}%`); }
    if (l.length < 3) colTips.push(`Dodaj ${l.length === 1 ? 'drugi album' : 'trzeci album'} z kolekcji ${COLLECTIONS[k].name}, a rabat wzrośnie do ${l.length === 1 ? '10' : '15'}% na całą kolekcję.`);
  });
  let label = discount?.code || '';
  if (colCut > cut) {
    if (cut && $('#codeHint')) $('#codeHint').textContent = `Kod ${discount.code} nie łączy się z rabatem za kolekcję – liczymy korzystniejszy, czyli rabat za kolekcję.`;
    cut = colCut; label = `kolekcja ${colNames.join(', ')}`;
  }
  $('#colTip').hidden = !colTips.length;
  $('#colTip').textContent = colTips.join(' ');
  const ship = Number(PRICE.shippingPLN || 0);
  $('#discountRow').hidden = !cut;
  if (cut) { $('#discountCode').textContent = label; $('#discountValue').textContent = `− ${formatPrice(cut)}`; }
  $('#sumShip').textContent = ship ? formatPrice(ship) : 'gratis';
  $('#sumCount').textContent = String(items.length);
  $('#sumItems').textContent = formatPrice(sum);
  $('#sumTotal').textContent = formatPrice(sum - cut + ship);
  window.PT.updateCartBadge();
}

const note = (el, type, text) => { el.innerHTML = ''; if (!text) return; const d = document.createElement('div'); d.className = `form-msg ${type}`; d.textContent = text; el.append(d); };

async function applyCode(code, quiet) {
  if (!code) return;
  try {
    const r = await fetch('/api/rabat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Nie udało się sprawdzić kodu.');
    discount = j;
    note($('#codeMsg'), 'ok', j.secondPercent ? `Kod ${j.code} dodany: drugi album −${j.secondPercent}%.` : `Kod ${j.code} dodany.`);
    $('#codeInput').value = j.code;
    const box = $('#codeInput').closest('details'); if (box) box.open = true;
    render();
  } catch (err) {
    discount = null;
    if (quiet) { try { localStorage.removeItem('pt-kod'); } catch { /* trudno */ } } else note($('#codeMsg'), 'err', err.message);
    render();
  }
}
$('#codeBtn').addEventListener('click', () => applyCode($('#codeInput').value.trim()));
// Kod z linku w mailu / reklamie (?kod=…) – zapamiętany przez growth.js, wpisuje się sam
try { const saved = JSON.parse(localStorage.getItem('pt-kod') || 'null'); if (saved?.code && Date.now() - saved.at < 30 * 864e5) applyCode(saved.code, true); } catch { /* brak pamięci */ }

$('#checkoutForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, out = $('#checkoutMsg'), items = cart.get();
  if (!items.length) return;
  if (items.some((it) => !it.pdfFile)) { note(out, 'err', 'Jeden z albumów trzeba dodać do koszyka jeszcze raz z edytora (instrukcja przy albumie).'); return; }
  if (!f.zgodaRegulamin.checked || !f.zgodaPersonalizacja.checked) { note(out, 'err', 'Zaznacz obie zgody, żeby przejść do płatności.'); return; }
  window.PT.track?.('zamawiam');
  const btn = $('#checkoutBtn'); btn.disabled = true; btn.textContent = 'Łączę z płatnościami…';
  try {
    const session = await window.PT.getSession().catch(() => null);
    const r = await fetch('/api/zamowienie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ items: items.map(({ thumb, thumbUrl, ...it }) => it), code: discount?.code || '', zgodaRegulamin: true, zgodaPersonalizacja: true, touch: window.PT.touch?.() || null }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error(j.error || 'Nie udało się przejść do płatności.');
    location.href = j.url;
  } catch (err) { note(out, 'err', err.message); btn.disabled = false; btn.textContent = 'Przejdź do płatności'; }
});
if (new URLSearchParams(location.search).get('anulowano')) note($('#checkoutMsg'), 'info', 'Płatność została przerwana. Albumy czekają w koszyku – możesz spróbować ponownie.');

window.PTCart = { render };
window.addEventListener('pt:prices', render);
render();
})();
