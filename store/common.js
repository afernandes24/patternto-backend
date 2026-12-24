/* PatternTo – wspólne rzeczy dla stron sklepu: nagłówek, stopka, cennik,
 * koszyk, konfiguracja i logowanie (Supabase Auth – jak w Akta Detektywa). */
(() => {
'use strict';

const COUNTRIES_OLD = {
  AL: 'Albania', AT: 'Austria', BA: 'Bośnia i Hercegowina', BE: 'Belgia', BG: 'Bułgaria', CH: 'Szwajcaria',
  CY: 'Cypr', CZ: 'Czechy', DE: 'Niemcy', DK: 'Dania', EE: 'Estonia', ES: 'Hiszpania', FI: 'Finlandia',
  FR: 'Francja', GB: 'Wielka Brytania', GR: 'Grecja', HR: 'Chorwacja', HU: 'Węgry', IE: 'Irlandia',
  IS: 'Islandia', IT: 'Włochy', LT: 'Litwa', LU: 'Luksemburg', LV: 'Łotwa', MD: 'Mołdawia', ME: 'Czarnogóra',
  MK: 'Macedonia Północna', NL: 'Holandia', NO: 'Norwegia', PL: 'Polska', PT: 'Portugalia', RO: 'Rumunia',
  RS: 'Serbia', SE: 'Szwecja', SI: 'Słowenia', SK: 'Słowacja', TR: 'Turcja', UA: 'Ukraina', XK: 'Kosowo', GE: 'Gruzja',
  AD: 'Andora', BY: 'Białoruś', LI: 'Liechtenstein', MC: 'Monako', MT: 'Malta', RU: 'Rosja', SM: 'San Marino', VA: 'Watykan',
};
// Nazwa kraju na okładce: domyślnie po angielsku, na życzenie po polsku
const COUNTRIES_EN_OLD = {
  AL: 'Albania', AT: 'Austria', BA: 'Bosnia and Herzegovina', BE: 'Belgium', BG: 'Bulgaria', CH: 'Switzerland',
  CY: 'Cyprus', CZ: 'Czech Republic', DE: 'Germany', DK: 'Denmark', EE: 'Estonia', ES: 'Spain', FI: 'Finland',
  FR: 'France', GB: 'United Kingdom', GR: 'Greece', HR: 'Croatia', HU: 'Hungary', IE: 'Ireland',
  IS: 'Iceland', IT: 'Italy', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', MD: 'Moldova', ME: 'Montenegro',
  MK: 'North Macedonia', NL: 'Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', RO: 'Romania',
  RS: 'Serbia', SE: 'Sweden', SI: 'Slovenia', SK: 'Slovakia', TR: 'Turkey', UA: 'Ukraine', XK: 'Kosovo', GE: 'Georgia',
  AD: 'Andorra', BY: 'Belarus', LI: 'Liechtenstein', MC: 'Monaco', MT: 'Malta', RU: 'Russia', SM: 'San Marino', VA: 'Vatican',
};
// Baza krajów świata: store/kraje.js (window.PT_KRAJE = { kod: [PL, EN, kontynent, aliasy] }).
// Bez niej (stara strona w pamięci przeglądarki) zostaje dawna lista europejska.
const KRAJE = window.PT_KRAJE || Object.fromEntries(Object.keys(COUNTRIES_OLD).map((k) => [k, [COUNTRIES_OLD[k], COUNTRIES_EN_OLD[k], 'eu', []]]));
const COUNTRIES = Object.fromEntries(Object.entries(KRAJE).map(([k, v]) => [k, v[0]]));
const COUNTRIES_EN = Object.fromEntries(Object.entries(KRAJE).map(([k, v]) => [k, v[1]]));
const coverName = (code, lang) => (lang === 'pl' ? COUNTRIES[code] : COUNTRIES_EN[code] || COUNTRIES[code]);
// Ta sama kolejność i kolory co w edytorze – okładka w podglądzie wygląda tak samo
const COVER_COLORS = ['#F2BCC9', '#CFE0C8', '#F8D5BE', '#CFE4F2', '#E3D3EE', '#F7EBB5', '#F2C4C4', '#E9DCCB'];
const coverColor = (code) => COVER_COLORS[Math.max(0, Object.keys(COUNTRIES).indexOf(code)) % COVER_COLORS.length];

// Cennik – domyślny, nadpisywany z panelu admina (/api/ustawienia)
const PRICE = { base: 119, perTwoPages: 3, shipping: 0, currency: 'zł' };
const price = (pages) => PRICE.base + Math.max(0, (pages - 30) / 2) * PRICE.perTwoPages;
const formatPrice = (v) => `${(Math.round(v * 100) / 100).toFixed(2).replace('.', ',').replace(',00', '')} ${PRICE.currency}`;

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
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Nagłówek i stopka (te same na każdej stronie) ────────────────────────────
const NAV = [['Albumy', [['/albumy', 'Podróże'], ['/swieta-i-okazje', 'Święta i okazje'], ['/albumy#kolekcje', 'Kolekcje']]], ['/jak-to-dziala', 'Jak to działa'], ['/o-nas', 'O nas'], ['/faq', 'FAQ'], ['/kontakt', 'Kontakt']];
const LEGAL_LINKS = [
  ['/regulamin', 'Regulamin'], ['/polityka-prywatnosci', 'Polityka prywatności'], ['/polityka-cookies', 'Polityka cookies'],
  ['/zwroty-i-reklamacje', 'Zwroty i reklamacje'], ['/dostawa', 'Dostawa'], ['/nota-prawna', 'Nota prawna'],
];
const currentPath = () => (window.PT_ROUTE || location.pathname).replace(/\/$/, '') || '/';
// Czy w przeglądarce jest zapisana sesja Supabase (bez ładowania biblioteki)
const hasSession = () => { try { return Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k)); } catch { return false; } };

// Stempel pocztowy (SVG) – motyw podróży używany na stronie
let pmSeq = 0;
function postmark(top, bottom, { size = 132, color = '#C47A8E', rotate = -12, waves = true } = {}) {
  const id = `pm${++pmSeq}`;
  const t = esc(String(top).toUpperCase()), b = esc(String(bottom).toUpperCase());
  return `<svg class="postmark" width="${size * (waves ? 1.9 : 1)}" height="${size}" viewBox="0 0 ${waves ? 250 : 132} 132" aria-hidden="true" style="transform:rotate(${rotate}deg)">
    <defs><path id="${id}t" d="M22 66a44 44 0 0 1 88 0"/><path id="${id}b" d="M18 66a48 48 0 0 0 96 0"/></defs>
    <g fill="none" stroke="${color}" stroke-width="2.2"><circle cx="66" cy="66" r="62"/><circle cx="66" cy="66" r="38" stroke-width="1.4"/>
    ${waves ? '<path d="M140 40q14-9 28 0t28 0t28 0t24 0M140 58q14-9 28 0t28 0t28 0t24 0M140 76q14-9 28 0t28 0t28 0t24 0M140 94q14-9 28 0t28 0t28 0t24 0"/>' : ''}</g>
    <g fill="${color}" font-family="DM Sans, sans-serif" font-weight="700" letter-spacing="2">
      <text font-size="13"><textPath href="#${id}t" startOffset="50%" text-anchor="middle">${t}</textPath></text>
      <text font-size="12"><textPath href="#${id}b" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">${b}</textPath></text>
      <text x="66" y="73" font-family="Anton, sans-serif" font-weight="400" font-size="20" letter-spacing="0" text-anchor="middle">★</text></g>
  </svg>`;
}

const LOGO = '<img src="/store/img/logo.png" alt="PatternTo" width="1070" height="130">';
const LOGO_FOOT = '<img src="/store/img/logo-full-light.png" alt="PatternTo" width="1070" height="130">';

function renderChrome() {
  const here = currentPath();
  document.querySelectorAll('#siteHeader, [data-site-header]').forEach((head) => {
    const links = NAV.map(([href, label]) => {
      if (!Array.isArray(label)) return `<a href="${href}"${here === href ? ' aria-current="page"' : ''}>${label}</a>`;
      // grupa z rozwijaną listą (Albumy: Podróże, Święta i okazje, Kolekcje)
      const on = label.some(([h]) => h === here);
      return `<div class="s-drop"><button type="button" class="s-drop-btn${on ? ' on' : ''}" aria-expanded="false">${href}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
        <div class="s-drop-menu">${label.map(([h, l]) => `<a href="${h}"${here === h ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div></div>`;
    }).join('');
    const account = hasSession() ? '<a href="/konto" class="s-account">Moje konto</a>' : '<a href="/logowanie" class="s-account">Zaloguj się</a>';
    head.className = 's-header';
    head.innerHTML = `<div class="wrap">
      <a class="s-logo" href="/">${LOGO}</a>
      <a class="s-cart-mini" href="/koszyk" aria-label="Koszyk"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg><span data-cart-count>0</span></a>
      <button type="button" class="s-burger" aria-expanded="false" aria-controls="siteNav" aria-label="Menu"><span></span><span></span><span></span></button>
      <nav class="s-nav" id="siteNav" aria-label="Menu">${links}${account}
        <a class="s-cart" href="/koszyk"${here === '/koszyk' ? ' aria-current="page"' : ''}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>
          <span>Koszyk (<span data-cart-count>0</span>)</span>
        </a>
      </nav></div>`;
  });
  document.querySelectorAll('.s-drop').forEach((d) => {
    const b = d.querySelector('.s-drop-btn');
    b.addEventListener('click', (e) => { e.stopPropagation(); const open = !d.classList.contains('open'); document.querySelectorAll('.s-drop.open').forEach((x) => { x.classList.remove('open'); x.querySelector('.s-drop-btn').setAttribute('aria-expanded', 'false'); }); d.classList.toggle('open', open); b.setAttribute('aria-expanded', String(open)); });
  });
  document.addEventListener('click', () => document.querySelectorAll('.s-drop.open').forEach((x) => { x.classList.remove('open'); x.querySelector('.s-drop-btn').setAttribute('aria-expanded', 'false'); }));
  // Telefon: menu zwinięte pod przyciskiem ☰
  document.querySelectorAll('.s-burger').forEach((btn) => {
    const head = btn.closest('.s-header');
    btn.addEventListener('click', () => {
      const open = !head.classList.contains('nav-open');
      head.classList.toggle('nav-open', open); btn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && head.classList.contains('nav-open')) { head.classList.remove('nav-open'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
  });
  document.querySelectorAll('#siteFooter, [data-site-footer]').forEach((foot) => {
    foot.className = 's-footer';
    foot.innerHTML = `<div class="wrap">
      <div class="f-brand"><a class="s-logo" href="/">${LOGO_FOOT}</a>
        <p>Albumy z podróży w twardej oprawie. Projektujesz na stronie, my drukujemy i wysyłamy.</p></div>
      <nav class="f-col" aria-label="Sklep"><h2>Sklep</h2><a href="/">Zaprojektuj album</a><a href="/albumy">Podróże</a><a href="/swieta-i-okazje">Święta i okazje</a><a href="/jak-to-dziala">Jak to działa</a><a href="/koszyk">Koszyk</a><a href="${hasSession() ? '/konto' : '/logowanie'}">Moje konto</a></nav>
      <nav class="f-col" aria-label="Pomoc"><h2>Pomoc</h2><a href="/faq">FAQ</a><a href="/kontakt">Kontakt</a><a href="/dostawa">Dostawa</a><a href="/zwroty-i-reklamacje">Zwroty i reklamacje</a><a href="/o-nas">O nas</a></nav>
      <nav class="f-col" aria-label="Dokumenty"><h2>Dokumenty</h2>${LEGAL_LINKS.filter(([h]) => !['/dostawa', '/zwroty-i-reklamacje'].includes(h)).map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</nav>
      <div class="f-news" data-newsletter="stopka"></div>
      <p class="f-copy">© ${new Date().getFullYear()} PatternTo · Album jest produktem personalizowanym, dlatego nie podlega zwrotowi.</p>
    </div>`;
  });
  document.querySelectorAll('[data-stamp]').forEach((el) => { const [a, b] = el.dataset.stamp.split('|'); el.innerHTML = postmark(a, b || 'PatternTo', { size: 112, rotate: 10 }); });
  updateCartBadge();
}

// ── Konfiguracja z serwera ───────────────────────────────────────────────────
let configP = null;
function getConfig() {
  if (window.PT_CONFIG) return Promise.resolve(window.PT_CONFIG);
  configP = configP || fetch('/api/config').then((r) => r.json()).catch(() => ({ authReady: false, contactEmail: '' }));
  return configP;
}

let pricesLoaded = false;
async function loadPrices() {
  if (pricesLoaded || window.PT_OFFLINE_SITE) return;
  pricesLoaded = true;
  try {
    const { prices } = await (await fetch('/api/ustawienia')).json();
    if (prices) {
      PRICE.base = Number(prices.basePLN) || PRICE.base;
      PRICE.perTwoPages = Number(prices.perTwoPagesPLN) || 0;
      PRICE.shipping = Number(prices.shippingPLN) || 0;
      window.dispatchEvent(new Event('pt:prices'));
    }
  } catch { /* zostaje cennik domyślny */ }
}

// ── Logowanie (Supabase) ─────────────────────────────────────────────────────
let clientP = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s); });
}
async function supabaseClient() {
  const cfg = await getConfig();
  if (!cfg.authReady) return null;
  clientP = clientP || (async () => {
    if (!window.supabase) await loadScript('/store/vendor/supabase.js');
    return window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, detectSessionInUrl: true } });
  })();
  return clientP;
}
async function getSession() {
  const sb = await supabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

// Kolekcje okładek – serie w jednym stylu (pole „collection” w okladki.json)
const COLLECTIONS = {
  tidal: { name: 'Tidal', desc: 'Muszle, morze i nadmorskie kraje' },
  lemo: { name: 'Lemonade', desc: 'Lemoniady i kratka – wakacje na południu' },
  viva: { name: 'Viva España', desc: 'Zabytki słonecznej Hiszpanii' },
  drinks: { name: 'Drinks', desc: 'Drinki z miast, w których się je pije' },
  winter: { name: 'Frost & Peaks', desc: 'Śnieg, góry i zimowe wyjazdy' },
  greek: { name: 'Greek Islands', desc: 'Greckie wyspy w morskich, niebieskich kolorach' },
};
// Święta i okazje: okładki bez kraju (kod ZZ), w kategoriach
const OCCASIONS = { dziecko: 'Dziecko', urodziny: 'Urodziny', slub: 'Ślub', znajomi: 'Ze znajomymi', zima: 'Zima', swieta: 'Święta' };
window.PT = { OCCASIONS, COLLECTIONS, COUNTRIES, COUNTRIES_EN, KRAJE, coverName, COVER_COLORS, coverColor, PRICE, price, formatPrice, cart, updateCartBadge, norm, esc, renderChrome, getConfig, supabaseClient, getSession, loadPrices, LEGAL_LINKS, postmark };

const start = () => { renderChrome(); loadPrices(); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
window.addEventListener('storage', updateCartBadge);
})();
