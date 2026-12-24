/* PatternTo – strona „Święta i okazje”: okładki bez kraju (kod ZZ) w kategoriach, szukajka, wybór liczby stron */
(() => {
'use strict';
const { OCCASIONS = {}, COLLECTIONS = {}, esc, price, formatPrice, norm } = window.PT;
const $ = (s) => document.querySelector(s);
const st = { cat: '', q: '', sort: 'new', list: [], pick: null, pages: 30 };
try { const s = JSON.parse(localStorage.getItem('pt-albumy') || '{}'); if (s.pages) st.pages = s.pages; } catch {}
const keep = () => { try { const s = JSON.parse(localStorage.getItem('pt-albumy') || '{}'); localStorage.setItem('pt-albumy', JSON.stringify({ ...s, pages: st.pages })); } catch {} };
const fold = (s) => (norm ? norm(s) : String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l'));
const title = (c) => c.place?.pl || c.place?.en || c.name || 'Okładka';
const catName = (c) => OCCASIONS[c.occasion] || '';
const mock = (c, big) => {
  const full = c.flat || c.mockup;
  if (!full) return c.url;
  return big ? full : full.replace('/assets/gotowe-okladki/', '/assets/min/gotowe-okladki/g/');
};
const plural = (n) => (n === 1 ? 'okładka' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'okładki' : 'okładek');

function renderCats() {
  const used = Object.keys(OCCASIONS).filter((k) => st.list.some((c) => c.occasion === k));
  $('#occKind').innerHTML = [['', 'Wszystkie'], ...used.map((k) => [k, OCCASIONS[k]])]
    .map(([k, n]) => `<button type="button" class="chip" data-cat="${k}" aria-pressed="${st.cat === k}">${esc(n)}</button>`).join('');
}
function render() {
  const q = fold(st.q.trim());
  let list = st.list.filter((c) => !st.cat || c.occasion === st.cat);
  if (q) list = list.filter((c) => c._search.includes(q));
  const by = (c) => fold(title(c));
  if (st.sort === 'az') list.sort((a, b) => by(a).localeCompare(by(b), 'pl') || a._i - b._i);
  if (st.sort === 'za') list.sort((a, b) => by(b).localeCompare(by(a), 'pl') || a._i - b._i);
  if (st.sort === 'new') list.sort((a, b) => a._i - b._i);
  $('#albumsCount').textContent = `${list.length} ${plural(list.length)} · każda od ${formatPrice(price(30))}`;
  $('#albumsGrid').innerHTML = list.length ? list.map((c) => `
    <button type="button" class="album-card" data-id="${esc(c.id)}">
      <span class="album-img"><img src="${esc(mock(c))}" alt="" loading="lazy" decoding="async"></span>
      <strong>${esc(title(c))}</strong>
      ${catName(c) ? `<span class="small">${esc(catName(c))}</span>` : ''}
      ${c.collection && COLLECTIONS[c.collection] ? `<span class="col-badge">Kolekcja ${esc(COLLECTIONS[c.collection].name)}</span>` : ''}
    </button>`).join('') : `<p class="small">Nic nie znaleźliśmy dla „${esc(st.q)}”.</p>`;
  document.querySelectorAll('#occKind [data-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === st.cat)));
}
function renderPick() {
  const c = st.pick; if (!c) return;
  $('#pickImg').src = mock(c, true);
  $('#pickTitle').textContent = title(c);
  $('#pickKind').textContent = catName(c);
  const col = c.collection && COLLECTIONS[c.collection];
  $('#pickCol').hidden = !col;
  if (col) { $('#pickCol').textContent = `Kolekcja ${col.name} – 2 albumy −10%, 3 −15% · zobacz serię`; $('#pickCol').dataset.col = c.collection; }
  $('#pickInfo').textContent = 'Twarda oprawa 21 × 28 cm. W edytorze zmienisz napis (np. na imię albo datę), kolory, wzór i grafiki.';
  const r = $('#pickPages'); r.value = String(st.pages);
  r.style.setProperty('--fill', `${((st.pages - 30) / 70) * 100}%`);
  $('#pickPagesNum').textContent = String(st.pages);
  $('#pickPrice').textContent = formatPrice(price(st.pages));
  $('#pickStart').href = `/edytor?kraj=ZZ&strony=${st.pages}&okladka=${encodeURIComponent(c.id)}`;
}

$('#occKind').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  st.cat = b.dataset.cat;
  const u = new URL(location.href); if (st.cat) u.searchParams.set('okazja', st.cat); else u.searchParams.delete('okazja');
  history.replaceState(null, '', u);
  render();
});
$('#albumsGrid').addEventListener('click', (e) => {
  const b = e.target.closest('.album-card'); if (!b) return;
  st.pick = st.list.find((c) => c.id === b.dataset.id); renderPick();
  $('#albumPick').showModal();
});
$('#albumPick').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#pickCol').addEventListener('click', (e) => { location.href = `/kolekcje?kolekcja=${encodeURIComponent(e.currentTarget.dataset.col)}`; });
$('#pickPages').addEventListener('input', (e) => { st.pages = parseInt(e.target.value, 10); keep(); renderPick(); });
$('#albumsQ').addEventListener('input', (e) => { st.q = e.target.value; render(); });
$('#albumsSort').addEventListener('change', (e) => { st.sort = e.target.value; render(); });
window.addEventListener('pt:prices', () => { render(); renderPick(); });

const cat0 = new URLSearchParams(location.search).get('okazja');
if (cat0 && OCCASIONS[cat0]) st.cat = cat0;
const sortSel = $('#albumsSort');
sortSel.innerHTML = '<option value="new">Polecane</option><option value="az">A–Z</option><option value="za">Z–A</option>';

fetch('/api/gotowe-okladki?kraj=ZZ&lekko=1').then((r) => r.json()).catch(() => []).then((list) => {
  st.list = (Array.isArray(list) ? list : []).filter((c) => c.country === 'ZZ').map((c, i) => ({
    ...c, _i: i, _search: fold([c.place?.en, c.place?.pl, c.name, OCCASIONS[c.occasion]].filter(Boolean).join(' ')),
  }));
  renderCats();
  render();
});
})();
