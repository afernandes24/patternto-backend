/* PatternTo – opinia o albumie z linku w mailu (bez logowania): gwiazdki, tekst, podpis, zdjęcie albumu */
(() => {
'use strict';
const { esc } = window.PT;
const root = document.getElementById('revRoot');
const qs = new URLSearchParams(location.search);
const e = qs.get('e') || '', k = qs.get('k') || '';
const startRating = Math.min(5, Math.max(0, Number(qs.get('ocena')) || 0));
const nr = qs.get('nr');
const LABELS = ['', 'Słabo', 'Tak sobie', 'Dobrze', 'Bardzo dobrze', 'Rewelacja!'];

async function loadHeic() {
  if (window.HeicTo) return window.HeicTo;
  await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = '/store/vendor/heic-to.js'; s.onload = ok; s.onerror = fail; document.head.append(s); });
  return window.HeicTo;
}
/** Zdjęcie → JPEG max 1600 px (mniejszy plik, bez danych GPS z telefonu). */
async function toJpeg(file) {
  let blob = file;
  if (/heic|heif/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) {
    const H = await loadHeic();
    blob = await H({ blob: file, type: 'image/jpeg', quality: 0.9 });
  }
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.84);
}

function formHtml(o, rating) {
  return `<form class="card review-form" data-id="${esc(o.id)}" novalidate>
    <p class="small" style="margin:0">Zamówienie nr ${esc(o.number)} · ${esc(o.albums.join(', '))}</p>
    <fieldset class="stars-pick"><legend>Twoja ocena</legend>
      ${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === rating ? 'checked' : ''}><span aria-hidden="true">★</span><span class="sr-only">${n} z 5</span></label>`).join('')}
      <span class="stars-label">${esc(LABELS[rating] || '')}</span></fieldset>
    <label class="field">Kilka zdań o albumie<textarea name="body" rows="5" maxlength="1500" placeholder="Jak wyszedł druk, okładka, kolory? Komu go pokazałeś(-aś)?" required></textarea></label>
    <label class="field">Podpis pod opinią<input name="name" maxlength="40" placeholder="np. Ola z Gdyni" required></label>
    <div class="photo-pick"><label class="s-btn" for="ph-${esc(o.id)}">📷 Dodaj zdjęcie albumu</label><input id="ph-${esc(o.id)}" type="file" accept="image/*,.heic,.heif" hidden>
      <span class="small">Nieobowiązkowe – ale zdjęcie najbardziej pomaga innym. Pokażemy je przy opinii.</span><img class="photo-prev" alt="Podgląd zdjęcia" hidden></div>
    <p class="small">Opinię zobaczymy przed publikacją. Na stronie pokażemy tylko podpis, ocenę, tekst i zdjęcie – bez adresu e-mail.</p>
    <button class="s-btn s-btn-primary s-btn-big" type="submit">Wyślij opinię</button>
    <div class="form-msg" role="status" aria-live="polite" hidden></div>
  </form>`;
}

function bind(form) {
  let photo = null;
  const msg = form.querySelector('.form-msg');
  const show = (type, text) => { msg.hidden = false; msg.className = `form-msg ${type}`; msg.textContent = text; };
  form.querySelectorAll('input[name=rating]').forEach((r) => r.addEventListener('change', () => { form.querySelector('.stars-label').textContent = LABELS[r.value]; }));
  const file = form.querySelector('input[type=file]'), prev = form.querySelector('.photo-prev');
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try { photo = await toJpeg(f); prev.src = photo; prev.hidden = false; } catch { photo = null; show('err', 'Nie udało się wczytać zdjęcia. Spróbuj innego pliku (JPG lub PNG).'); }
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const rating = Number(form.querySelector('input[name=rating]:checked')?.value || 0);
    if (!rating) return show('err', 'Wybierz ocenę – kliknij gwiazdkę.');
    if (form.body.value.trim().length < 10) return show('err', 'Napisz choć jedno zdanie (min. 10 znaków).');
    if (form.name.value.trim().length < 2) return show('err', 'Podpisz się, np. imieniem i miastem.');
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Wysyłam…';
    try {
      const r = await fetch('/api/opinia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e, k, orderId: form.dataset.id, rating, body: form.body.value, name: form.name.value, photo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Nie udało się wysłać opinii.');
      if (j.code) { try { localStorage.setItem('pt-kod', JSON.stringify({ code: j.code, at: Date.now() })); } catch { /* trudno */ } }
      form.outerHTML = `<div class="card review-done"><p class="hand" style="font-size:28px;color:var(--accent-deep);margin:0">Dziękujemy!</p><h2>Opinia wysłana</h2>
        <p>Przeczytamy ją i pokażemy na stronie.</p>
        ${j.code ? `<div class="nl-code card"><span class="small">Podziękowanie · −${esc(j.percent)}% na kolejny album</span><strong>${esc(j.code)}</strong><span class="small">Wysłaliśmy go też mailem. Wpisze się sam w koszyku.</span></div>` : ''}
        <p><a class="s-btn s-btn-primary" href="/">Zrób kolejny album</a></p></div>`;
      window.PT.track?.('opinia');
    } catch (err) { show('err', err.message); btn.disabled = false; btn.textContent = 'Wyślij opinię'; }
  });
}

async function start() {
  const r = await fetch(`/api/opinia?e=${encodeURIComponent(e)}&k=${encodeURIComponent(k)}`).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (!r || !r.ok) {
    root.innerHTML = `<h1>Link wygasł albo jest niepełny</h1><p class="lead">${esc(j.error || 'Otwórz link jeszcze raz bezpośrednio z maila.')} Możesz też po prostu odpisać na maila – przeczytamy każdą opinię.</p>`;
    return;
  }
  const list = [...j.orders].sort((a, b) => (String(a.number) === nr ? -1 : String(b.number) === nr ? 1 : 0));
  const todo = list.filter((o) => !o.review);
  root.innerHTML = `<p class="hand" style="font-size:28px;color:var(--accent-deep);margin:0">Twoja opinia</p><h1>Jak wyszedł album?</h1>
    <p class="lead">Kilka zdań od Ciebie pomoże innym podróżnikom zdecydować się na swój album – a nam robić je jeszcze lepiej. W podziękowaniu dostaniesz kod rabatowy na kolejny album.</p>
    <div class="review-list">${todo.map((o, i) => formHtml(o, i === 0 ? startRating : 0)).join('')}
    ${list.filter((o) => o.review).map((o) => `<div class="card review-done"><p class="small" style="margin:0">Zamówienie nr ${esc(o.number)}</p><p><strong>${'★'.repeat(o.review.rating)}</strong> ${esc(o.review.body)}</p><p class="small">${o.review.status === 'approved' ? 'Opinia jest na stronie – dziękujemy!' : 'Dziękujemy – opinia czeka na publikację.'}</p></div>`).join('')}
    ${list.length ? '' : '<p class="small">Nie znaleźliśmy opłaconych zamówień dla tego adresu.</p>'}</div>`;
  root.querySelectorAll('.review-form').forEach(bind);
}
start();
})();
