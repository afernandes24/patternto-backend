/* PatternTo – koszyk (na razie zapis w przeglądarce, płatności później) */
(() => {
'use strict';
const { COUNTRIES, price, formatPrice, cart } = window.PT;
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
    const b = document.createElement('b'); b.textContent = it.title || COUNTRIES[it.dest] || '';
    const tl = b.textContent.length; b.style.fontSize = tl > 12 ? '7px' : tl > 9 ? '9px' : tl > 7 ? '11px' : '13px';
    const y = document.createElement('span'); y.textContent = it.year || '';
    cover.append(b, y);

    const info = document.createElement('div');
    info.className = 'cart-info';
    const t = document.createElement('strong');
    t.textContent = `Album ${(it.title || '').charAt(0) + (it.title || '').slice(1).toLowerCase()} ${it.year || ''}`.trim();
    const d = document.createElement('span');
    d.className = 'small';
    d.textContent = `${it.pages} stron, twarda oprawa, 216 × 286 mm`;
    const actions = document.createElement('div');
    actions.className = 'actions';
    const edit = document.createElement('a'); edit.href = '/edytor'; edit.textContent = 'Edytuj projekt';
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'linklike'; rm.textContent = 'Usuń';
    rm.addEventListener('click', () => { const all = cart.get(); all.splice(i, 1); cart.set(all); render(); });
    actions.append(edit, rm);
    info.append(t, d, actions);

    const p = document.createElement('span');
    p.className = 'cart-price';
    p.textContent = formatPrice(price(it.pages));
    li.append(cover, info, p);
    list.append(li);
  });

  const sum = items.reduce((a, it) => a + price(it.pages), 0);
  $('#sumCount').textContent = String(items.length);
  $('#sumItems').textContent = formatPrice(sum);
  $('#sumTotal').textContent = formatPrice(sum);
  window.PT.updateCartBadge();
}

$('#checkoutBtn').addEventListener('click', () => $('#payDialog').showModal());
$('#payClose').addEventListener('click', () => $('#payDialog').close());

window.PTCart = { render };
window.addEventListener('pt:prices', render);
render();
})();
