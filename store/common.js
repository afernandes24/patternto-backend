/* PatternTo – wspólne rzeczy dla strony głównej i koszyka */
(() => {
'use strict';

const COUNTRIES = {
  AL: 'Albania', AT: 'Austria', BA: 'Bośnia i Hercegowina', BE: 'Belgia', BG: 'Bułgaria', CH: 'Szwajcaria',
  CY: 'Cypr', CZ: 'Czechy', DE: 'Niemcy', DK: 'Dania', EE: 'Estonia', ES: 'Hiszpania', FI: 'Finlandia',
  FR: 'Francja', GB: 'Wielka Brytania', GR: 'Grecja', HR: 'Chorwacja', HU: 'Węgry', IE: 'Irlandia',
  IS: 'Islandia', IT: 'Włochy', LT: 'Litwa', LU: 'Luksemburg', LV: 'Łotwa', MD: 'Mołdawia', ME: 'Czarnogóra',
  MK: 'Macedonia Północna', NL: 'Holandia', NO: 'Norwegia', PL: 'Polska', PT: 'Portugalia', RO: 'Rumunia',
  RS: 'Serbia', SE: 'Szwecja', SI: 'Słowenia', SK: 'Słowacja', TR: 'Turcja', UA: 'Ukraina', XK: 'Kosowo',
};
// Ta sama kolejność i kolory co w edytorze – okładka w podglądzie wygląda tak samo
const COVER_COLORS = ['#E3A9A4', '#B9C7AE', '#E6C29C', '#A9BFD4', '#CDB3D6', '#E7B49A', '#F2BED7', '#D9C2B6'];
const coverColor = (code) => COVER_COLORS[Math.max(0, Object.keys(COUNTRIES).indexOf(code)) % COVER_COLORS.length];

// CENY PRZYKŁADOWE – do ustalenia. Cena za 20 stron + dopłata za każde kolejne 2 strony.
const PRICE = { base: 119, perTwoPages: 3, currency: 'zł' };
const price = (pages) => PRICE.base + Math.max(0, (pages - 20) / 2) * PRICE.perTwoPages;
const formatPrice = (v) => `${v.toFixed(2).replace('.', ',').replace(',00', '')} ${PRICE.currency}`;

const CART_KEY = 'pt-cart-v1';
const cart = {
  get() { try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; } },
  set(items) { localStorage.setItem(CART_KEY, JSON.stringify(items)); updateCartBadge(); },
};
function updateCartBadge() {
  const n = cart.get().length;
  document.querySelectorAll('[data-cart-count]').forEach((e) => { e.textContent = String(n); });
}

const norm = (x) => x.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');

window.PT = { COUNTRIES, COVER_COLORS, coverColor, PRICE, price, formatPrice, cart, updateCartBadge, norm };
document.addEventListener('DOMContentLoaded', updateCartBadge);
window.addEventListener('storage', updateCartBadge);
})();
