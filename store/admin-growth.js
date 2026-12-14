/* PatternTo – dodatkowe działy panelu admina (jak w Aktach Detektywa):
 * Statystyki z mapą, Ewidencja sprzedaży, Maile automatyczne, Newsletter, Kody QR
 * oraz limit działalności nierejestrowanej i „na żywo” na Pulpicie. */
(() => {
'use strict';
const zg = (g) => `${(Number(g || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} zł`;
const pct = (v) => `${(v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0)}%`;
const RANGES = [[1, 'Dziś'], [7, '7 dni'], [30, '30 dni'], [90, '90 dni'], [365, 'Rok']];
const WEEK = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'nd'];
const CH_COLOR = { 'Meta Ads': '#5B8DEF', 'Google Ads': '#E8B44C', Facebook: '#3B5998', Instagram: '#D9628C', TikTok: '#3FB8AF', Pinterest: '#C8323C', Mail: '#5FA36A', Wyszukiwarka: '#C9A227', 'Inne strony': '#9B7BC8', Bezpośrednio: '#A8968E', Nieznane: '#D3C1B6' };
const dot = (c) => `<span class="ch-dot" style="background:${CH_COLOR[c] || '#D3C1B6'}" aria-hidden="true"></span>`;
let liveTimer = null;
const stopLive = () => { clearInterval(liveTimer); liveTimer = null; };

// ── Pulpit: limit kwartalny + na żywo ─────────────────────────────────────
async function pulpit(box, { api, flash, esc, show }) {
  stopLive();
  const [l, live] = await Promise.all([api('GET', '/api/admin/limit'), api('GET', '/api/admin/na-zywo').catch(() => null)]);
  const used = l.shopGrosze + l.otherGrosze, share = l.limitGrosze ? used / l.limitGrosze : 0;
  const tone = share >= 1 ? 'over' : share >= 0.8 ? 'warn' : '';
  box.innerHTML = `<section class="card limit-card ${tone}" style="margin-top:18px">
    <div class="row-between"><h2>Limit działalności nierejestrowanej – ten kwartał</h2><strong class="mono">${zg(used)} / ${zg(l.limitGrosze)}</strong></div>
    <div class="meter" aria-hidden="true"><span style="width:${Math.min(100, Math.round(share * 100))}%"></span><span class="meter-other" style="left:${Math.min(100, (l.shopGrosze / l.limitGrosze) * 100)}%;width:${Math.min(100, (l.otherGrosze / l.limitGrosze) * 100)}%"></span></div>
    <p class="small">PatternTo: <strong>${zg(l.shopGrosze)}</strong> · inne działalności nierejestrowane (np. Akta): <strong>${zg(l.otherGrosze)}</strong>.
      ${share >= 1 ? '<strong class="warn-text">Limit przekroczony – masz 7 dni na rejestrację działalności w CEIDG. Skonsultuj się z księgowym.</strong>' : share >= 0.8 ? '<strong class="warn-text">Zbliżasz się do limitu. Po przekroczeniu trzeba zarejestrować działalność (7 dni).</strong>' : `Wykorzystano ${Math.round(share * 100)}% limitu od ${l.quarterStart.split('-').reverse().join('.')}.`}</p>
    <form class="row-gap" id="otherForm"><label class="small" for="otherPLN">Przychód z innych działalności w tym kwartale (zł):</label>
      <input id="otherPLN" name="otherPLN" type="number" min="0" step="0.01" value="${(l.otherGrosze / 100).toFixed(2)}" class="inp" style="width:140px"><button class="s-btn" type="submit">Zapisz</button></form>
    <p class="small">Limit liczy się dla Ciebie jako osoby – sumuj sprzedaż ze wszystkich sklepów bez firmy. ${l.ledgerReady ? '' : 'Kwota sklepu liczona z zamówień – <strong>uruchom supabase/statystyki-newsletter.sql</strong>, żeby działała ewidencja.'}</p>
  </section>
  ${live?.ready ? `<section class="card" style="margin-top:18px"><div class="row-between"><h2>Na żywo</h2><button type="button" class="linklike" id="goStats">Statystyki →</button></div>
    <div class="live-row"><div><span class="small">Teraz w sklepie</span><strong>${live.activeNow > 0 ? '<i class="pulse"></i>' : ''}${live.activeNow}</strong></div><div><span class="small">Dziś odwiedzających</span><strong>${live.todayVisitors}</strong></div><div><span class="small">Dziś wyświetleń</span><strong>${live.todayViews}</strong></div></div></section>` : ''}`;
  box.querySelector('#otherForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('PUT', '/api/admin/limit', { otherPLN: e.target.otherPLN.value }); flash('Zapisano.'); pulpit(box, { api, flash, esc, show }); } catch (err) { flash(err.message, 'err'); }
  });
  box.querySelector('#goStats')?.addEventListener('click', () => show('statystyki'));
}

// ── Statystyki ────────────────────────────────────────────────────────────
let statsDays = 30;
function bars(title, rows, esc, { total, empty = 'Brak danych w tym okresie.', cls = '' } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);
  return `<section class="card ${cls}"><h2>${title}</h2>${rows.length ? `<ul class="bars">${rows.map((r) => `<li title="${esc(r.label)}: ${r.value}"><div class="bar-label"><span>${esc(r.label)}</span><span class="mono">${r.value} <span class="muted-s">· ${pct(sum ? r.value / sum : 0)}</span></span></div><div class="bar"><span style="width:${(r.value / max) * 100}%"></span></div></li>`).join('')}</ul>` : `<p class="small">${empty}</p>`}</section>`;
}
function hourChart(title, values, unit) {
  const max = Math.max(1, ...values);
  return `<section class="card"><h2>${title}</h2><div class="hours">${values.map((v, h) => `<div title="${h}:00–${h}:59 – ${v} ${unit}"><span style="height:${Math.max(v ? 4 : 0, (v / max) * 100)}%"></span></div>`).join('')}</div><div class="axis mono"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div></section>`;
}
async function statystyki(el, ctx) {
  const { api, esc } = ctx;
  stopLive();
  el.innerHTML = '<p class="small">Liczę statystyki…</p>';
  const [s, live] = await Promise.all([api('GET', `/api/admin/statystyki?dni=${statsDays}`), api('GET', '/api/admin/na-zywo')]);
  const excluded = document.cookie.split('; ').includes('pt_nie_licz=1');
  const maxDay = Math.max(1, ...s.daily.map((d) => d.visitors));
  const chTotal = s.channels.reduce((a, r) => a + r.revenue, 0);
  el.innerHTML = `<div class="stats-page">
  <div class="row-between"><p class="small" style="margin:0">Bez adminów, ich zamówień (testów) i botów${s.botsFiltered ? ` (pominięto ${s.botsFiltered} wejść z USA)` : ''}.</p>
    <nav class="seg" aria-label="Okres">${RANGES.map(([d, l]) => `<button type="button" data-days="${d}" aria-pressed="${d === s.days}">${l}</button>`).join('')}</nav></div>
  ${!s.ready ? '<div class="form-msg err">Brak tabeli statystyk – uruchom w Supabase plik <strong>supabase/statystyki-newsletter.sql</strong>.</div>' : ''}
  <section class="card"><div class="row-between"><h2>Na żywo</h2><span class="small">odświeża się co 30 s</span></div>
    <div class="live-row" id="liveRow">${liveHtml(live)}</div></section>
  <div class="card exclude-row"><p>${excluded ? '<strong class="ok-text">To urządzenie nie jest liczone</strong> w statystykach.' : '<strong>To urządzenie jest liczone</strong> jak zwykły odwiedzający.'} <span class="small">Na telefonie wejdź raz do panelu, a wyłączy się samo.</span></p>
    <button type="button" class="s-btn" id="exclBtn">${excluded ? 'Licz to urządzenie' : 'Nie licz tego urządzenia'}</button></div>
  <div class="stats">
    <div class="card stat"><span>Odwiedzający</span><strong>${s.visitors}</strong><small>${s.views} wyświetleń stron</small></div>
    <div class="card stat"><span>Opłacone zamówienia</span><strong>${s.paidOrders}</strong><small>konwersja ${pct(s.conversion)}</small></div>
    <div class="card stat"><span>Przychód</span><strong>${zg(s.revenue)}</strong><small>${s.paidOrders ? `średnio ${zg(s.avgOrder)} / zamówienie` : '&nbsp;'}</small></div>
    <div class="card stat"><span>Zaangażowanie</span><strong>${s.pagesPerVisitor.toFixed(1)} str.</strong><small>na osobę · ${pct(s.bounce)} wyszło po 1 stronie</small></div>
  </div>
  <section class="card"><h2>Odwiedzający dziennie</h2>
    <div class="days" role="img" aria-label="Wykres odwiedzających dziennie">${s.daily.map((d) => `<div title="${d.date}: ${d.visitors} odwiedzających${d.orders ? `, ${d.orders} zam. · ${zg(d.revenue)}` : ''}"><span style="height:${Math.max(d.visitors ? 3 : 0, (d.visitors / maxDay) * 100)}%"></span>${d.revenue ? '<i></i>' : ''}</div>`).join('')}</div>
    <div class="axis mono"><span>${s.daily[0]?.date || ''}</span><span>● = dzień ze sprzedażą</span><span>${s.daily[s.daily.length - 1]?.date || ''}</span></div></section>
  <div class="stats-grid">
    <section class="card span2"><h2>Kanały: skąd przychodzą i skąd kupują</h2><p class="small">Każde zamówienie ma zapisane źródło wejścia (reklama, mail, Google…). Konwersja = zamówienia ÷ odwiedzający z danego kanału.</p>
      ${s.channels.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>Kanał</th><th class="r">Odwiedzający</th><th class="r">Koszyk</th><th class="r">Zamówienia</th><th class="r">Przychód</th><th class="r">Konw.</th></tr></thead><tbody>
      ${s.channels.map((r) => `<tr><td>${dot(r.channel)} ${esc(r.channel)}</td><td class="r mono">${r.visitors}</td><td class="r mono">${r.carts}</td><td class="r mono"><strong>${r.orders}</strong></td><td class="r mono">${zg(r.revenue)}${chTotal ? ` <span class="muted-s">· ${pct(r.revenue / chTotal)}</span>` : ''}</td><td class="r mono muted-s">${r.visitors ? pct(r.orders / r.visitors) : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Brak danych w tym okresie.</p>'}</section>
    <section class="card span2 meta-card"><div class="row-between"><h2>${dot('Meta Ads')} Reklamy Meta (Facebook / Instagram)</h2><span class="small">wydatki i kliknięcia: Menedżer reklam</span></div>
      <div class="live-row">${[['Weszli z reklam', s.meta.visitors], ['Dodali do koszyka', s.meta.carts], ['Kupili', s.meta.orders], ['Przychód z reklam', zg(s.meta.revenue)]].map(([k, v]) => `<div><span class="small">${k}</span><strong>${v}</strong></div>`).join('')}</div>
      ${s.meta.ads.length ? `<div class="meta-split"><div class="table-wrap"><table class="admin-table"><thead><tr><th>Reklama</th><th class="r">Weszli</th><th class="r">Koszyk</th><th class="r">Kupili</th><th class="r">Przychód</th></tr></thead><tbody>${s.meta.ads.map((a) => `<tr><td>${esc(a.label)}</td><td class="r mono">${a.visitors}</td><td class="r mono">${a.carts}</td><td class="r mono"><strong>${a.orders}</strong></td><td class="r mono">${zg(a.revenue)}</td></tr>`).join('')}</tbody></table></div>
        <div><p class="small" style="margin-top:0"><strong>Gdzie kliknęli</strong></p>${s.meta.placements.map((p) => `<div class="bar-label"><span>${esc(p.label)}</span><span class="mono">${p.value}</span></div>`).join('') || '<p class="small">—</p>'}</div></div>` : '<p class="small">Jeszcze nikt nie wszedł z reklamy w tym okresie. W linkach reklam ustaw utm_source=fb/ig, utm_medium=paid, utm_content=nazwa reklamy.</p>'}</section>
    <section class="card span2"><div class="row-between"><h2>Kupujący – skąd się wzięli</h2><div class="legend">${s.buyerChannels.map((c) => `<span>${dot(c.label)} ${esc(c.label)}: <strong>${c.value}</strong></span>`).join('')}</div></div>
      ${s.buyers.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr><th>Kiedy</th><th>Nr</th><th>Kupujący</th><th>Skąd</th><th>Albumy</th><th>Miasto</th><th class="r">Kwota</th></tr></thead><tbody>
      ${s.buyers.map((b) => `<tr><td class="mono nowrap">${new Date(b.at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td><td class="mono">${b.number}</td><td class="mono">${esc(b.email)}</td>
        <td>${dot(b.channel)} ${esc(b.channel)}${b.detail || b.code ? `<br><span class="small">${esc([b.detail, b.code && `kod ${b.code}`].filter(Boolean).join(' · '))}</span>` : ''}</td><td class="small">${esc(b.albums.join(', '))}</td><td class="small">${esc(b.city || '—')}</td><td class="r mono">${zg(b.total)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">Brak opłaconych zamówień w tym okresie.</p>'}
      <p class="small">„Nieznane” = zamówienia sprzed włączenia śledzenia źródeł albo osoba wróciła innego dnia z zakładki.</p></section>
    <section class="card span2" id="mapCard"><p class="small">Wczytuję mapę…</p></section>
    ${bars('Skąd przychodzą (strony / utm_source)', s.sources, esc)}
    ${bars('Lejek zakupowy', s.funnel, esc, { total: s.funnel[0]?.value })}
    ${s.newsletter?.ready ? `<section class="card"><h2>Newsletter → zakupy</h2><p class="small">Osoby zapisane w tym okresie i ile z nich potem kupiło.</p>
      <div class="mini-grid">${[['Zapisali się', s.newsletter.signups], ['Potwierdzili e-mail', `${s.newsletter.confirmed}${s.newsletter.signups ? ` · ${Math.round((s.newsletter.confirmed / s.newsletter.signups) * 100)}%` : ''}`], ['Kupili później', `${s.newsletter.buyers}${s.newsletter.confirmed ? ` · ${((s.newsletter.buyers / s.newsletter.confirmed) * 100).toFixed(1).replace('.', ',')}%` : ''}`], ['Przychód od nich', zg(s.newsletter.revenue)]].map(([k, v]) => `<div><span class="small">${k}</span><strong>${v}</strong></div>`).join('')}</div>
      <p class="small">Zamówienia z kodem powitalnym (DRUGI…): <strong>${s.newsletter.codeOrders}</strong> · ${zg(s.newsletter.codeRevenue)}.</p></section>` : ''}
    <section class="card"><h2>Kierunki: projektowali → kupili</h2>${s.dests.length ? `<table class="admin-table"><thead><tr><th>Kraj</th><th class="r">Projektowali</th><th class="r">Albumy</th><th class="r">Konw.</th></tr></thead><tbody>${s.dests.map((d) => `<tr><td>${esc(d.name)}</td><td class="r mono">${d.views}</td><td class="r mono">${d.sold}</td><td class="r mono muted-s">${d.views ? pct(d.sold / d.views) : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="small">Brak danych w tym okresie.</p>'}</section>
    ${bars('Strony wejścia (pierwsza odwiedzona)', s.landing, esc)}
    ${bars('Najczęściej oglądane strony', s.pages, esc)}
    ${hourChart('Godziny wizyt', s.hours, 'odwiedzających')}
    ${hourChart('Godziny zakupów', s.buyHours, 'zamówień')}
    <section class="card"><h2>Dni tygodnia</h2><ul class="week">${WEEK.map((d, i) => `<li><span>${d}</span><div class="bar"><span style="width:${(s.weekdays.visitors[i] / Math.max(1, ...s.weekdays.visitors)) * 100}%"></span></div><span class="mono small">${s.weekdays.visitors[i]} <span class="ok-text">· ${s.weekdays.orders[i]} zam.</span></span></li>`).join('')}</ul></section>
    ${bars('Urządzenia', s.devices, esc)}
    ${bars('Kraje', s.countries, esc)}
    ${bars('Kampanie (utm_campaign)', s.campaigns, esc, { empty: 'Linki w newsletterze i reklamach mają utm_campaign – wejścia z nich pojawią się tutaj.' })}
    ${bars('Kody rabatowe (opłacone)', s.coupons, esc, { empty: 'Nikt jeszcze nie użył kodu w tym okresie.' })}
  </div>
  <p class="small">Odwiedzający liczeni są osobno każdego dnia (bez cookies nie da się rozpoznać tej samej osoby następnego dnia). Dane starsze niż 13 miesięcy są usuwane. Lokalizacja: włącz w Cloudflare „Add visitor location headers”.</p>
  </div>`;
  el.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { statsDays = Number(b.dataset.days); statystyki(el, ctx); }));
  el.querySelector('#exclBtn').addEventListener('click', () => {
    document.cookie = excluded ? 'pt_nie_licz=; Path=/; Max-Age=0' : `pt_nie_licz=1; Path=/; Max-Age=${60 * 60 * 24 * 400}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    statystyki(el, ctx);
  });
  liveTimer = setInterval(async () => {
    if (!document.body.contains(el.querySelector('#liveRow'))) return stopLive();
    if (document.hidden) return;
    try { el.querySelector('#liveRow').innerHTML = liveHtml(await api('GET', '/api/admin/na-zywo')); } catch { /* następnym razem */ }
  }, 30000);
  renderMap(el.querySelector('#mapCard'), s.map, esc);
}
const liveHtml = (l) => [['Teraz w sklepie', l.activeNow, 'ostatnie 5 minut'], ['Dziś odwiedzających', l.todayVisitors, 'od północy'], ['Dziś wyświetleń', l.todayViews, 'wszystkie strony']]
  .map(([k, v, h], i) => `<div><span class="small">${k}</span><strong>${i === 0 && v > 0 ? '<i class="pulse"></i>' : ''}${v}</strong><span class="small">${h}</span></div>`).join('');

// ── Mapa Polski: powiaty / województwa + miasta ───────────────────────────
let geoP = null;
const loadGeo = () => (geoP = geoP || Promise.all([fetch('/store/admin-geo/poland.json').then((r) => r.json()), fetch('/store/admin-geo/powiaty.json').then((r) => r.json())]));
const K = 3338.43, LON0 = 14.1229, MERC = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)), MERC_TOP = MERC(54.8358);
const project = (lat, lon) => ({ x: 8 + K * (((lon - LON0) * Math.PI) / 180), y: 8.3 + K * (MERC_TOP - MERC(lat)) });
const STEPS = [0.18, 0.32, 0.48, 0.64, 0.82];
const fill = (v, max) => (v <= 0 ? '#F3ECE6' : `rgba(196,122,142,${STEPS[Math.min(4, Math.floor((v / max) * 4.999))]})`);
async function renderMap(card, m, esc) {
  const [pl, pow] = await loadGeo();
  const WOJ = Object.fromEntries(pl.voivodeships.map((v) => [v.code, v.name]));
  const st = { mode: 'visitors', level: 'powiaty', dots: true, all: false };
  const draw = () => {
    const regions = st.mode === 'buyers' ? m.buyers : m.visitors;
    const cities = st.mode === 'buyers' ? m.cityBuyers : m.cityVisitors;
    const powiaty = st.mode === 'buyers' ? m.powiatBuyers : m.powiatVisitors;
    const maxR = Math.max(1, ...Object.values(regions)), maxP = Math.max(1, ...Object.values(powiaty)), maxC = Math.max(1, ...cities.map((c) => c.value));
    const totalC = cities.reduce((a, c) => a + c.value, 0);
    const points = cities.filter((c) => c.lat != null && c.lon != null && c.lat > 48.9 && c.lat < 55 && c.lon > 14 && c.lon < 24.3).map((c) => ({ ...c, ...project(c.lat, c.lon), r: 3.5 + 13 * Math.sqrt(c.value / maxC) })).sort((a, b) => b.r - a.r);
    const powRanked = pow.map((p) => ({ ...p, value: powiaty[p.id] ?? 0 })).filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
    const regRanked = pl.voivodeships.map((v) => ({ ...v, value: regions[v.code] ?? 0 })).filter((v) => v.value > 0).sort((a, b) => b.value - a.value);
    const listed = st.all ? cities : cities.slice(0, 12);
    card.innerHTML = `<div class="row-between"><h2>Mapa: skąd ${st.mode === 'buyers' ? 'kupują' : 'odwiedzają'}</h2>
      <div class="map-ctrl"><nav class="seg">${[['powiaty', 'Powiaty'], ['woj', 'Województwa']].map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${st.level === k}">${l}</button>`).join('')}</nav>
      <button type="button" class="seg-btn" data-dots aria-pressed="${st.dots}">${st.dots ? '●' : '○'} Miasta</button>
      <nav class="seg">${[['visitors', 'Odwiedzający'], ['buyers', 'Kupujący']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${st.mode === k}">${l}</button>`).join('')}</nav></div></div>
      <div class="map-split"><div class="map-wrap"><svg viewBox="${pl.viewBox}" role="img" aria-label="Mapa Polski">
        ${st.level === 'woj'
          ? pl.voivodeships.map((v) => `<path d="${v.d}" fill="${fill(regions[v.code] ?? 0, maxR)}" stroke="#fff" stroke-width="1.5" data-tip="r:${v.code}"/>`).join('')
          : pow.map((p) => `<path d="${p.d}" fill="${fill(powiaty[p.id] ?? 0, maxP)}" stroke="#fff" stroke-width="0.6" data-tip="p:${p.id}"/>`).join('') + pl.voivodeships.map((v) => `<path d="${v.d}" fill="none" stroke="#B9A398" stroke-width="1.4" pointer-events="none"/>`).join('')}
        ${st.dots ? points.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="${st.mode === 'buyers' ? 'rgba(95,163,106,.8)' : 'rgba(69,51,46,.55)'}" stroke="#fff" stroke-width="1.5" data-tip="c:${esc(c.name)}"/>`).join('') : ''}
      </svg><div class="map-tip" hidden></div>
      <p class="small">Kolor = powiat / województwo, kropka = miasto (im większa, tym więcej osób). Lokalizacja z adresu IP – przybliżona do miasta.</p></div>
      <div><p class="small" style="margin-top:0"><strong>Miasta</strong></p>
        ${cities.length ? `<ul class="plain">${listed.map((c) => `<li class="bar-label"><span>${esc(c.name)}</span><span class="mono">${c.value} <span class="muted-s">· ${Math.round((c.value / totalC) * 100)}%</span></span></li>`).join('')}</ul>${cities.length > 12 ? `<button type="button" class="linklike" data-all>${st.all ? 'Pokaż mniej' : `Pokaż wszystkie (${cities.length})`}</button>` : ''}`
          : '<p class="small">Brak danych o miastach. Włącz w Cloudflare: Rules → Transform Rules → Managed Transforms → „Add visitor location headers”.</p>'}
        ${powRanked.length ? `<details ${st.level === 'powiaty' ? 'open' : ''}><summary class="small">Powiaty (${powRanked.length})</summary><ul class="plain scroll">${powRanked.map((p) => `<li class="bar-label"><span>${esc(p.name)} <span class="muted-s">· ${p.woj}</span></span><span class="mono">${p.value}</span></li>`).join('')}</ul></details>` : ''}
        ${regRanked.length ? `<details><summary class="small">Województwa</summary><ul class="plain">${regRanked.map((v) => `<li class="bar-label"><span>${esc(v.name)}</span><span class="mono">${v.value}</span></li>`).join('')}</ul></details>` : ''}
        ${st.mode === 'buyers' && m.buyersAbroad.length ? `<p class="small"><strong>Spoza Polski</strong></p><ul class="plain">${m.buyersAbroad.map((r) => `<li class="bar-label"><span>${esc(r.label)}</span><span class="mono">${r.value}</span></li>`).join('')}</ul>` : ''}
        ${st.mode === 'buyers' && m.buyersUnknown ? `<p class="small">Bez ustalonej lokalizacji: ${m.buyersUnknown}.</p>` : ''}
      </div></div>`;
    card.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => { st.level = b.dataset.level; draw(); }));
    card.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { st.mode = b.dataset.mode; draw(); }));
    card.querySelector('[data-dots]').addEventListener('click', () => { st.dots = !st.dots; draw(); });
    card.querySelector('[data-all]')?.addEventListener('click', () => { st.all = !st.all; draw(); });
    const tip = card.querySelector('.map-tip'), wrap = card.querySelector('.map-wrap');
    const showTip = (e) => {
      const t = e.target.closest('[data-tip]')?.dataset.tip;
      if (!t) { tip.hidden = true; return; }
      const [k, id] = [t[0], t.slice(2)];
      let html = '';
      if (k === 'c') { const c = cities.find((x) => x.name === id); html = `<strong>${esc(id)}</strong><br>${st.mode === 'buyers' ? 'Kupujący' : 'Odwiedzający'}: ${c?.value ?? 0}${st.mode === 'buyers' && c?.revenue ? `<br>Przychód: ${zg(c.revenue)}` : ''}`; }
      if (k === 'p') { const p = pow.find((x) => String(x.id) === id); html = `<strong>pow. ${esc(p.name)}</strong><br><span class="muted-s">woj. ${esc(WOJ[p.woj] || p.woj)}</span><br>Odwiedzający: ${m.powiatVisitors[id] ?? 0}<br>Kupujący: ${m.powiatBuyers[id] ?? 0}${m.powiatRevenue[id] ? `<br>Przychód: ${zg(m.powiatRevenue[id])}` : ''}`; }
      if (k === 'r') html = `<strong>woj. ${esc(WOJ[id])}</strong><br>Odwiedzający: ${m.visitors[id] ?? 0}<br>Kupujący: ${m.buyers[id] ?? 0}${m.revenue[id] ? `<br>Przychód: ${zg(m.revenue[id])}` : ''}`;
      const box = wrap.getBoundingClientRect();
      tip.innerHTML = html; tip.hidden = false;
      tip.style.left = `${Math.min(box.width - 170, e.clientX - box.left + 12)}px`; tip.style.top = `${e.clientY - box.top + 12}px`;
    };
    wrap.addEventListener('mousemove', showTip); wrap.addEventListener('click', showTip); wrap.addEventListener('mouseleave', () => { tip.hidden = true; });
  };
  draw();
}

// ── Ewidencja sprzedaży ───────────────────────────────────────────────────
let ledgerMonth = '';
async function download(api, url, name, flash) {
  const session = await window.PT.getSession();
  const r = await fetch(url, { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
  if (!r.ok) { const j = await r.json().catch(() => ({})); flash(j.error || `Błąd ${r.status}`, 'err'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.append(a); a.click(); a.remove();
}
async function ewidencja(el, { api, flash }) {
  stopLive();
  const d = await api('GET', `/api/admin/ewidencja${ledgerMonth ? `?m=${ledgerMonth}` : ''}`);
  const L = d.ledger, share = d.limitGrosze ? Math.min(1, d.quarterGrosze / d.limitGrosze) : 0;
  const day = (iso) => iso.split('-').reverse().join('.');
  el.innerHTML = `<div class="row-between" style="justify-content:flex-end">
    <button type="button" class="s-btn s-btn-primary" id="ledgerCsv">↓ Pobierz ${d.label} (Excel)</button></div>
  <nav class="seg months" aria-label="Miesiące" style="margin:14px 0">${d.months.map((x) => `<button type="button" data-m="${x.m}" aria-pressed="${x.m === L.month}">${x.label}</button>`).join('')}</nav>
  <section class="card limit-card ${share >= 0.8 ? 'warn' : ''}"><div class="row-between"><span>Przychód PatternTo w bieżącym kwartale (limit działalności nierejestrowanej)</span><strong class="mono">${zg(d.quarterGrosze)} / ${zg(d.limitGrosze)}</strong></div>
    <div class="meter"><span style="width:${share * 100}%"></span></div><p class="small">Przychód z innych działalności (np. Akta) dopisujesz na Pulpicie – limit jest wspólny.</p></section>
  <div class="table-wrap" style="margin-top:14px"><table class="admin-table"><thead><tr><th>Lp.</th><th>Data</th><th class="r">Sprzedaż</th><th class="r">Zwroty</th><th class="r">Przychód dnia</th><th class="r">Narastająco w miesiącu</th><th>Zamówienia</th></tr></thead><tbody>
    ${L.days.map((x) => `<tr><td class="mono">${x.lp}</td><td class="mono">${day(x.date)}</td><td class="r mono">${zg(x.salesGrosze)}</td><td class="r mono ${x.refundsGrosze ? 'warn-text' : 'muted-s'}">${zg(x.refundsGrosze)}</td><td class="r mono"><strong>${zg(x.netGrosze)}</strong></td><td class="r mono">${zg(x.cumulativeGrosze)}</td><td class="mono small">${x.orders.join(', ')}</td></tr>`).join('') || '<tr><td colspan="7" class="small" style="text-align:center;padding:24px">Brak sprzedaży w tym miesiącu.</td></tr>'}
    </tbody>${L.days.length ? `<tfoot><tr><th colspan="2">Razem ${d.label}</th><th class="r mono">${zg(L.salesGrosze)}</th><th class="r mono">${zg(L.refundsGrosze)}</th><th class="r mono">${zg(L.netGrosze)}</th><th></th><th></th></tr></tfoot>` : ''}</table></div>
  <p class="small">Kwoty to ceny zapłacone przez klientów, przed prowizją Stripe. Prowizji ani kosztów Gelato nie odejmuje się od przychodu (koszty liczysz osobno do PIT).</p>`;
  el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { ledgerMonth = b.dataset.m; ewidencja(el, { api, flash }); }));
  el.querySelector('#ledgerCsv').addEventListener('click', () => download(api, `/api/admin/ewidencja/eksport?m=${L.month}`, `ewidencja-patternto-${L.month}.csv`, flash));
}

// ── Newsletter ────────────────────────────────────────────────────────────
async function newsletter(el, { api, flash, esc, date }) {
  stopLive();
  const d = await api('GET', '/api/admin/newsletter');
  el.innerHTML = `<div class="row-between"><p style="margin:0">Potwierdzeni: <strong class="ok-text">${d.confirmed}</strong> · czekają na potwierdzenie: ${d.pending} · wypisani: ${d.unsubscribed}</p>
    <button type="button" class="s-btn" id="nlCsv">↓ Eksport CSV (potwierdzeni)</button></div>
  <p class="small">Zapis jest dwuetapowy: osoba wpisuje e-mail, potwierdza link w mailu i od razu dostaje osobisty kod „drugi album −%”. Newsletter co tydzień i przypomnienia ustawiasz w dziale <strong>Maile</strong>.</p>
  <div class="table-wrap"><table class="admin-table"><thead><tr><th>E-mail</th><th>Status</th><th>Zapis</th><th>Potwierdzenie</th><th>Skąd</th></tr></thead><tbody>
  ${d.rows.map((r) => `<tr><td>${esc(r.email)}</td><td>${r.status === 'confirmed' ? '<span class="badge ok-badge">potwierdzony</span>' : r.status === 'pending' ? '<span class="badge">czeka</span>' : '<span class="badge muted-badge">wypisany</span>'}</td><td class="small">${date(r.created_at)}</td><td class="small">${r.confirmed_at ? date(r.confirmed_at) : '—'}</td><td class="small">${esc(r.source || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="small" style="text-align:center;padding:24px">Brak zapisów.</td></tr>'}
  </tbody></table></div>`;
  el.querySelector('#nlCsv').addEventListener('click', () => download(api, '/api/admin/newsletter/eksport', `newsletter-${new Date().toISOString().slice(0, 10)}.csv`, flash));
}

// ── Maile automatyczne ────────────────────────────────────────────────────
const DAYS = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
async function maile(el, ctx) {
  const { api, flash, esc, date } = ctx;
  stopLive();
  const d = await api('GET', '/api/admin/maile-auto');
  const w = d.weekly, f = d.followup, nl = d.newsletter;
  const left = Math.max(0, d.subscribers - w.sentThisWeek);
  el.innerHTML = `<div class="mail-page">
  ${!d.sendsReady ? '<div class="form-msg err">Najpierw uruchom w Supabase plik <strong>supabase/statystyki-newsletter.sql</strong>.</div>' : ''}
  <section class="card"><h2>Limit Resend</h2>${d.usage.ready ? `<div class="mini-grid">${[['Ostatnie 24 h', `${d.usage.day} / ${d.limits.daily}`], ['Ten miesiąc', `${d.usage.month} / ${d.limits.monthly}`], ['Marketing teraz', d.allowance > 0 ? `można ${d.allowance}` : 'czeka']].map(([k, v]) => `<div><span class="small">${k}</span><strong>${v}</strong></div>`).join('')}</div>
    <p class="small">Newsletter, przypomnienia i maile po zakupie idą równomiernie – najwyżej ${d.limits.perHour} na godzinę. Zawsze zostaje ${d.limits.reserve} maili na potwierdzenia zamówień.</p>` : '<p class="small warn-text">Licznik nie działa – uruchom w Supabase plik supabase/statystyki-newsletter.sql.</p>'}</section>
  <div class="stats">${[['Subskrybentów', d.subscribers], ['Newsletter w tym tygodniu', `${w.sentThisWeek} / ${d.subscribers}`], ['Czeka na mail po zakupie', f.pending.length], ['Wysłano po zakupie', f.sent.length]].map(([k, v]) => `<div class="card stat"><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>

  <form class="card form-wide" id="weeklyForm"><h2>Newsletter co tydzień: „Kierunek tygodnia”</h2>
    <p class="small">Co tydzień inny kraj na pierwszym planie (z gotowymi okładkami, jeśli są), porada do albumu i <strong>kod tygodnia</strong> ważny do niedzieli. Kod tworzy się sam przy wysyłce. Świeżo zapisani (2 dni) dostają newsletter od kolejnego tygodnia.</p>
    <p>Ten tydzień (<span class="mono">${esc(w.week)}</span>): <strong>${esc(w.destName || w.dest)}</strong>${w.covers ? ` · ${w.covers} gotowe okładki` : ' · bez gotowych okładek (dodaj je w dziale Gotowe okładki)'} · wysłano ${w.sentThisWeek} z ${d.subscribers}</p>
    <label class="check"><input type="checkbox" name="auto" ${w.auto ? 'checked' : ''}> Wysyłaj sam co tydzień</label>
    <div class="row-gap">
      <label>Dzień<select name="dow" class="inp">${DAYS.map((x, i) => `<option value="${i + 1}"${w.dow === i + 1 ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Godzina<input name="hour" type="number" min="0" max="23" value="${w.hour}" class="inp" style="width:80px"></label>
      <label>Kod tygodnia<select name="kind" class="inp"><option value="second"${w.kind !== 'percent' ? ' selected' : ''}>drugi album −%</option><option value="percent"${w.kind === 'percent' ? ' selected' : ''}>−% na zamówienie</option></select></label>
      <label>Rabat %<input name="percent" type="number" min="5" max="90" value="${w.percent}" class="inp" style="width:80px"></label>
      <label>od ilu albumów<input name="min" type="number" min="1" max="6" value="${w.min}" class="inp" style="width:80px"></label>
      <label>albo stały kod<input name="code" value="${esc(w.code)}" placeholder="puste = kod tygodnia" class="inp mono" style="width:180px;text-transform:uppercase"></label>
    </div>
    <div class="row-gap"><button class="s-btn s-btn-primary" type="submit">Zapisz ustawienia</button><button class="s-btn" type="button" data-test="tydzien">Wyślij próbny do mnie</button><button class="s-btn" type="button" data-preview="tydzien">Podgląd</button><button class="s-btn" type="button" id="weeklyNow" ${left ? '' : 'disabled'}>Wyślij teraz (${left})</button></div>
  </form>

  <form class="card form-wide" id="welcomeForm"><h2>Kod powitalny: drugi album −%</h2>
    <p class="small">Po potwierdzeniu zapisu każdy dostaje osobisty, jednorazowy kod (DRUGI…). Tydzień przed końcem ważności – jedno przypomnienie, jeśli kod nie został użyty.</p>
    <div class="row-gap"><label>Rabat na drugi album %<input name="welcomePercent" type="number" min="5" max="100" value="${nl.welcomePercent}" class="inp" style="width:90px"></label>
      <label>Ważny dni<input name="welcomeDays" type="number" min="3" max="365" value="${nl.welcomeDays}" class="inp" style="width:90px"></label></div>
    <div class="row-gap"><button class="s-btn s-btn-primary" type="submit">Zapisz</button><button class="s-btn" type="button" data-test="powitalny">Próbny „powitalny”</button><button class="s-btn" type="button" data-preview="powitalny">Podgląd powitalnego</button><button class="s-btn" type="button" data-preview="przypomnienie">Podgląd przypomnienia</button></div>
  </form>

  <form class="card form-wide" id="followForm"><h2>Mail po zakupie</h2>
    <p class="small">Kilka dni po wysyłce albumu: „Jak wyszedł album?” – prośba o opinię i zdjęcie. Kod rabatowy na kolejny album dostają tylko osoby zapisane do newslettera.</p>
    <label class="check"><input type="checkbox" name="auto" ${f.auto ? 'checked' : ''}> Wysyłaj sam (sprawdza co 15 minut)</label>
    <div class="row-gap"><label>Ile dni po płatności<input name="days" type="number" min="0" max="60" value="${f.days}" class="inp" style="width:90px"></label>
      <label>Kod dla subskrybentów<input name="code" value="${esc(f.code)}" placeholder="np. DZIEKUJE15" class="inp mono" style="width:180px;text-transform:uppercase"></label></div>
    <p class="small">Kod do automatu utwórz w dziale Kody rabatowe – najlepiej bez daty ważności.</p>
    <div class="row-gap"><button class="s-btn s-btn-primary" type="submit">Zapisz</button><button class="s-btn" type="button" data-test="zakup">Wyślij próbny do mnie</button><button class="s-btn" type="button" data-preview="zakup">Podgląd</button><button class="s-btn" type="button" id="followNow" ${f.pending.length ? '' : 'disabled'}>Wyślij teraz (${f.pending.length})</button></div>
    ${f.pending.length ? `<p class="small" style="margin-top:14px"><strong>Czeka:</strong></p><ul class="plain">${f.pending.map((o) => `<li class="bar-label"><span>nr ${o.number} · ${esc(o.email)}</span><span class="small">${esc(o.items.join(', '))}</span></li>`).join('')}</ul>` : ''}
    ${f.sent.length ? `<details><summary class="small">Wysłane (${f.sent.length})</summary><ul class="plain">${f.sent.map((o) => `<li class="bar-label"><span>nr ${o.number} · ${esc(o.email)}</span><span class="small">${date(o.at)}</span></li>`).join('')}</ul></details>` : ''}
  </form>

  ${d.sends.length ? `<section class="card"><h2>Ostatnio wysłane (${d.sends.length})</h2><div class="table-wrap"><table class="admin-table"><thead><tr><th>E-mail</th><th>Mail</th><th>Kiedy</th></tr></thead><tbody>${d.sends.slice(0, 100).map((x) => `<tr><td>${esc(x.email)}</td><td class="mono small">${esc(x.campaign === 'SERIA-1' ? 'powitalny (kod)' : x.campaign === 'SERIA-2' ? 'przypomnienie o kodzie' : x.campaign)}</td><td class="small">${date(x.sent_at)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
  </div>`;
  const form = (id) => el.querySelector(id);
  const val = (f2) => Object.fromEntries([...new FormData(f2)].concat([['auto', f2.auto ? f2.auto.checked : undefined]]).filter(([, v]) => v !== undefined));
  form('#weeklyForm').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/admin/maile-auto/tydzien', val(e.target)); flash('Zapisano ustawienia newslettera.'); maile(el, ctx); } catch (err) { flash(err.message, 'err'); } });
  form('#welcomeForm').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/admin/maile-auto/powitalny', val(e.target)); flash('Zapisano.'); } catch (err) { flash(err.message, 'err'); } });
  form('#followForm').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/admin/maile-auto/po-zakupie', val(e.target)); flash('Zapisano ustawienia maila po zakupie.'); maile(el, ctx); } catch (err) { flash(err.message, 'err'); } });
  el.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { const r = await api('POST', '/api/admin/maile-auto/test', { typ: b.dataset.test }); flash(r.message || r.error, r.ok ? 'ok' : 'err'); } catch (err) { flash(err.message, 'err'); }
    b.disabled = false;
  }));
  el.querySelectorAll('[data-preview]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const m = await api('GET', `/api/admin/maile-auto/podglad?typ=${b.dataset.preview}`);
      const wrap = document.createElement('div');
      wrap.className = 'nl-pop';
      wrap.innerHTML = `<div class="mail-preview card" role="dialog" aria-modal="true" aria-label="Podgląd maila"><button type="button" class="nl-close" aria-label="Zamknij">×</button><p class="small" style="margin:0 40px 8px 0"><strong>Temat:</strong> ${esc(m.subject)}</p><iframe title="Podgląd maila" sandbox=""></iframe></div>`;
      document.body.append(wrap);
      wrap.querySelector('iframe').srcdoc = m.html;
      const close = () => wrap.remove();
      wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
      wrap.querySelector('.nl-close').addEventListener('click', close);
    } catch (err) { flash(err.message, 'err'); }
  }));
  form('#weeklyNow').addEventListener('click', async (e) => {
    if (!confirm(`Wysłać newsletter tego tygodnia teraz do ${left} subskrybentów?`)) return;
    e.target.disabled = true;
    try { const r = await api('POST', '/api/admin/maile-auto/tydzien/teraz'); flash(r.message); maile(el, ctx); } catch (err) { flash(err.message, 'err'); e.target.disabled = false; }
  });
  form('#followNow').addEventListener('click', async (e) => {
    if (!confirm(`Wysłać mail po zakupie do ${f.pending.length} osób?`)) return;
    e.target.disabled = true;
    try { const r = await api('POST', '/api/admin/maile-auto/po-zakupie/teraz', { minDays: 0 }); flash(r.message); maile(el, ctx); } catch (err) { flash(err.message, 'err'); e.target.disabled = false; }
  });
}

// ── Kody QR ───────────────────────────────────────────────────────────────
async function qr(el, ctx) {
  const { api, flash, esc, date, confirmInline } = ctx;
  stopLive();
  const d = await api('GET', '/api/admin/qr');
  const host = d.base.replace(/^https?:\/\//, '');
  const formHtml = (q = {}) => `<form class="row-gap qr-form" data-code="${esc(q.code || '')}">
    ${q.code ? '' : `<label>Kod (adres)<input name="code" required pattern="[a-z0-9-]{2,40}" placeholder="np. ulotka" class="inp mono" style="width:150px"></label>`}
    <label>Opis<input name="label" value="${esc(q.label || '')}" placeholder="np. Kartka w paczce" class="inp" style="width:200px"></label>
    <label>Prowadzi do<input name="target" required value="${esc(q.target || '/')}" list="qrTargets" class="inp mono" style="width:260px"></label>
    <button class="s-btn ${q.code ? '' : 's-btn-primary'}" type="submit">${q.code ? 'Zapisz' : 'Dodaj kod'}</button></form>`;
  el.innerHTML = `<p class="small" style="max-width:720px">Kod QR prowadzi na <span class="mono">${esc(host)}/qr/kod</span>, a sklep przekierowuje dalej – cel możesz zmienić w każdej chwili bez drukowania od nowa. Wejścia z kodu widać w Statystykach (utm_source=qr). Pomysł: kartka w paczce z kodem „drugi album −20%”.</p>
  <datalist id="qrTargets"><option value="/"><option value="/?kod=DRUGI20"><option value="/okladka?kraj=IT&amp;strony=30"><option value="/kontakt"><option value="/faq"></datalist>
  <section class="card"><h2>Nowy kod</h2>${formHtml()}</section>
  ${d.codes.map((q) => `<section class="card qr-card"><div class="row-between"><span class="mono"><strong>${esc(host)}/qr/${esc(q.code)}</strong></span><span class="small">Skany: <strong>${q.scans}</strong>${q.last_scan_at ? ` · ostatni ${date(q.last_scan_at)}` : ''}</span></div>
    ${formHtml(q)}
    <div class="row-gap small"><button type="button" class="linklike" data-png="${esc(q.code)}">↓ Pobierz PNG</button><button type="button" class="linklike" data-svg="${esc(q.code)}">↓ Pobierz SVG (do Canvy)</button><a href="/qr/${esc(q.code)}" target="_blank" rel="noopener">Test ↗ (liczy się jako skan)</a><button type="button" class="linklike" data-act="del" data-del="${esc(q.code)}">Usuń</button></div></section>`).join('') || '<p class="small">Nie ma jeszcze żadnych kodów.</p>'}`;
  el.querySelectorAll('.qr-form').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = f.dataset.code || f.code.value.trim().toLowerCase();
    try { await api('PUT', `/api/admin/qr/${encodeURIComponent(code)}`, { label: f.label.value, target: f.target.value.trim() }); flash('Zapisano kod QR.'); qr(el, ctx); } catch (err) { flash(err.message, 'err'); }
  }));
  el.querySelectorAll('[data-png]').forEach((b) => b.addEventListener('click', () => download(api, `/api/admin/qr/${b.dataset.png}/obraz`, `qr-${b.dataset.png}.png`, flash)));
  el.querySelectorAll('[data-svg]').forEach((b) => b.addEventListener('click', () => download(api, `/api/admin/qr/${b.dataset.svg}/obraz?format=svg`, `qr-${b.dataset.svg}.svg`, flash)));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirmInline(b.closest('section'))) return;
    await api('DELETE', `/api/admin/qr/${b.dataset.del}`); flash('Usunięto kod.'); qr(el, ctx);
  }));
}

// ── Opinie ────────────────────────────────────────────────────────────────
let revFilter = 'pending';
async function opinie(el, ctx) {
  const { api, flash, esc, date } = ctx;
  const d = await api('GET', `/api/admin/opinie${revFilter ? `?status=${revFilter}` : ''}`);
  const label = { pending: 'Do sprawdzenia', approved: 'Na stronie', rejected: 'Odrzucone' };
  el.innerHTML = `<div class="row-between"><nav class="seg">${[['pending', `Do sprawdzenia (${d.counts.pending})`], ['approved', `Na stronie (${d.counts.approved})`], ['rejected', `Odrzucone (${d.counts.rejected})`], ['', 'Wszystkie']].map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${revFilter === k}">${l}</button>`).join('')}</nav>
    <form class="row-gap" id="revSet"><label class="small">Kod za opinię −<input name="thanksPercent" type="number" min="0" max="90" value="${d.settings.thanksPercent}" class="inp" style="width:70px">%</label><label class="small">ważny<input name="thanksDays" type="number" min="7" max="365" value="${d.settings.thanksDays}" class="inp" style="width:80px">dni</label><button class="s-btn" type="submit">Zapisz</button></form></div>
  <p class="small">Klient dostaje link w mailu po zakupie (gwiazdki). Za każdą opinię – także krytyczną – dostaje jednorazowy kod rabatowy (0 = bez kodu). Na stronie pokazują się tylko zatwierdzone: na stronie głównej i przy wyborze okładki (najpierw opinie albumów z tego kraju).</p>
  ${d.reviews.map((r) => `<section class="card rev-admin" data-id="${esc(r.id)}">
    ${r.photo ? `<a href="${esc(r.photo)}" target="_blank" rel="noopener"><img src="${esc(r.photo)}" alt="Zdjęcie albumu od klienta"></a>` : '<div class="noimg">bez zdjęcia</div>'}
    <div><div class="row-between"><span><span class="stars">${'★'.repeat(r.rating)}<span class="stars-off">${'★'.repeat(5 - r.rating)}</span></span> <strong>${esc(r.author_name)}</strong></span><span class="small">${label[r.status]} · ${date(r.created_at)}</span></div>
      <blockquote>${esc(r.body)}</blockquote>
      <p class="small" style="margin:0">Zamówienie nr ${esc(r.order_number)} · ${esc(r.email)}${r.dests.length ? ` · ${esc(r.dests.join(', '))}` : ''}</p>
      <div class="row-gap" style="margin-top:10px">${r.status !== 'approved' ? '<button type="button" class="s-btn s-btn-primary" data-st="approved">Pokaż na stronie</button>' : ''}${r.status !== 'rejected' ? `<button type="button" class="s-btn" data-st="rejected">${r.status === 'approved' ? 'Ukryj' : 'Odrzuć'}</button>` : ''}${r.status === 'rejected' ? '<button type="button" class="s-btn" data-st="pending">Przywróć</button>' : ''}<button type="button" class="linklike" data-act="del">Usuń</button></div></div>
  </section>`).join('') || '<p class="small" style="margin-top:18px">Brak opinii w tym widoku.</p>'}`;
  el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { revFilter = b.dataset.f; opinie(el, ctx); }));
  el.querySelector('#revSet').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('PUT', '/api/admin/opinie-ustawienia', { thanksPercent: e.target.thanksPercent.value, thanksDays: e.target.thanksDays.value }); flash('Zapisano.'); } catch (err) { flash(err.message, 'err'); } });
  el.querySelectorAll('.rev-admin').forEach((card) => {
    card.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', async () => { try { await api('PATCH', `/api/admin/opinie/${card.dataset.id}`, { status: b.dataset.st }); flash(b.dataset.st === 'approved' ? 'Opinia jest na stronie.' : 'Zapisano.'); opinie(el, ctx); } catch (err) { flash(err.message, 'err'); } }));
    card.querySelector('[data-act=del]').addEventListener('click', async () => { if (!ctx.confirmInline(card)) return; try { await api('DELETE', `/api/admin/opinie/${card.dataset.id}`); flash('Usunięto opinię.'); opinie(el, ctx); } catch (err) { flash(err.message, 'err'); } });
  });
}

const stopFirst = (fn) => (el, ctx) => { stopLive(); return fn(el, ctx); };
window.PT_ADMIN_EXTRA = { pulpit, views: { statystyki, ewidencja: stopFirst(ewidencja), newsletter: stopFirst(newsletter), maile: stopFirst(maile), qr: stopFirst(qr), opinie: stopFirst(opinie) } };
})();
