/* PatternTo – logowanie i konto (Supabase Auth, tak jak w Akta Detektywa):
 * e-mail + hasło, potwierdzenie e-maila, reset hasła, konto, dostęp admina przez profiles.is_admin. */
(() => {
'use strict';
const { esc } = window.PT;
const root = document.getElementById('authRoot');
const path = () => (window.PT_ROUTE || location.pathname).replace(/\/$/, '');
const params = () => new URLSearchParams(window.PT_ROUTE_QUERY || location.search);
const safeNext = (v) => (v && v.startsWith('/') && !v.startsWith('//') ? v : '/konto');
const go = (href) => { if (window.PT_NAVIGATE) window.PT_NAVIGATE(href); else location.href = href; };

function translate(message) {
  const m = String(message || '').toLowerCase();
  if (m.includes('invalid login credentials')) return 'Nieprawidłowy e-mail lub hasło.';
  if (m.includes('email not confirmed')) return 'Najpierw potwierdź adres e-mail – link wysłaliśmy na Twoją skrzynkę.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'Konto z tym adresem już istnieje. Zaloguj się.';
  if (m.includes('password should be') || m.includes('weak password')) return 'Hasło jest za słabe – użyj co najmniej 8 znaków.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.';
  if (m.includes('same password')) return 'Nowe hasło musi różnić się od poprzedniego.';
  if (m.includes('sending') && m.includes('email')) return 'Nie udało się wysłać e-maila. Spróbuj ponownie za chwilę.';
  return 'Coś poszło nie tak. Spróbuj ponownie.';
}

const card = (title, lead, inner) => `<div class="card auth-card"><h1>${title}</h1>${lead ? `<p class="small" style="margin:0 0 18px">${lead}</p>` : ''}${inner}</div>`;
const notice = (type, text) => `<div class="form-msg ${type}">${esc(text)}</div>`;
let cfg = { authReady: false };

function bindForm(id, handler) {
  const form = document.getElementById(id);
  const out = form.querySelector('[data-msg]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    out.innerHTML = '';
    if (!cfg.authReady) { if (!form.querySelector('.form-msg.info')) out.innerHTML = notice('info', 'Logowanie będzie dostępne po podłączeniu bazy danych (Supabase).'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try { await handler(Object.fromEntries(new FormData(form)), out, form); }
    catch (err) { out.innerHTML = notice('err', translate(err.message)); }
    finally { btn.disabled = false; }
  });
}

async function sb() { const c = await window.PT.supabaseClient(); if (!c) throw new Error('Brak połączenia z bazą.'); return c; }

function viewLogin() {
  root.innerHTML = card('Zaloguj się', 'Na koncie zobaczysz swoje zamówienia.', `
    <form class="form" id="loginForm" style="max-width:none">
      <label>E-mail<input name="email" type="email" autocomplete="email" required></label>
      <label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>
      <div data-msg role="status" aria-live="polite"></div>
      <button class="s-btn s-btn-primary" type="submit">Zaloguj się</button>
      <div class="auth-links"><a href="/nie-pamietam-hasla">Nie pamiętam hasła</a><a href="/rejestracja">Nie masz konta? Załóż je</a></div>
    </form>`);
  bindForm('loginForm', async (d) => {
    const { error } = await (await sb()).auth.signInWithPassword({ email: d.email.trim(), password: d.password });
    if (error) throw error;
    window.PT.renderChrome();
    go(safeNext(params().get('next')));
  });
}

function viewRegister() {
  root.innerHTML = card('Załóż konto', 'Zajmie to chwilę. Potwierdzisz adres e-mail linkiem, który wyślemy.', `
    <form class="form" id="regForm" style="max-width:none">
      <label>Imię <span class="opt">(opcjonalnie)</span><input name="full_name" autocomplete="given-name" maxlength="120"></label>
      <label>E-mail<input name="email" type="email" autocomplete="email" required></label>
      <label>Powtórz e-mail<input name="email_confirm" type="email" autocomplete="email" required></label>
      <label>Hasło <span class="opt">(min. 8 znaków)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
      <label style="flex-direction:row;align-items:flex-start;font-weight:400;gap:10px"><input type="checkbox" name="terms" required style="width:20px;height:20px;margin-top:2px">
        <span>Akceptuję <a href="/regulamin">Regulamin</a> i zapoznałem/am się z <a href="/polityka-prywatnosci">Polityką prywatności</a>.</span></label>
      <div data-msg role="status" aria-live="polite"></div>
      <button class="s-btn s-btn-primary" type="submit">Załóż konto</button>
      <div class="auth-links"><a href="/logowanie">Masz już konto? Zaloguj się</a></div>
    </form>`);
  bindForm('regForm', async (d, out, form) => {
    const email = d.email.trim();
    if (email.toLowerCase() !== d.email_confirm.trim().toLowerCase()) { out.innerHTML = notice('err', 'Adresy e-mail się różnią – wpisz ten sam adres w obu polach.'); return; }
    if (d.password.length < 8) { out.innerHTML = notice('err', 'Hasło musi mieć co najmniej 8 znaków.'); return; }
    if (!d.terms) { out.innerHTML = notice('err', 'Zaakceptuj regulamin, żeby założyć konto.'); return; }
    const { data, error } = await (await sb()).auth.signUp({
      email, password: d.password,
      options: { emailRedirectTo: `${location.origin}/auth/callback?next=/konto`, data: { full_name: d.full_name.trim().slice(0, 120) } },
    });
    if (error) throw error;
    if (data.session) { window.PT.renderChrome(); go('/konto'); return; }
    form.querySelectorAll('input, button').forEach((i) => { i.disabled = true; });
    out.innerHTML = notice('ok', `Wysłaliśmy link aktywacyjny na adres ${email}. Kliknij go, aby dokończyć rejestrację.`);
  });
}

function viewReset() {
  root.innerHTML = card('Nie pamiętasz hasła?', 'Podaj e-mail konta – wyślemy link do ustawienia nowego hasła.', `
    <form class="form" id="resetForm" style="max-width:none">
      <label>E-mail<input name="email" type="email" autocomplete="email" required></label>
      <div data-msg role="status" aria-live="polite"></div>
      <button class="s-btn s-btn-primary" type="submit">Wyślij link</button>
      <div class="auth-links"><a href="/logowanie">Wróć do logowania</a></div>
    </form>`);
  bindForm('resetForm', async (d, out) => {
    await (await sb()).auth.resetPasswordForEmail(d.email.trim(), { redirectTo: `${location.origin}/auth/callback?next=/konto/nowe-haslo` });
    // Zawsze ta sama odpowiedź – nie zdradzamy, czy konto istnieje
    out.innerHTML = notice('ok', 'Jeśli konto z tym adresem istnieje, wysłaliśmy link do ustawienia nowego hasła.');
  });
}

function viewNewPassword() {
  root.innerHTML = card('Ustaw nowe hasło', '', `
    <form class="form" id="newPassForm" style="max-width:none">
      <label>Nowe hasło <span class="opt">(min. 8 znaków)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
      <div data-msg role="status" aria-live="polite"></div>
      <button class="s-btn s-btn-primary" type="submit">Zapisz hasło</button>
    </form>`);
  bindForm('newPassForm', async (d, out) => {
    if (d.password.length < 8) { out.innerHTML = notice('err', 'Hasło musi mieć co najmniej 8 znaków.'); return; }
    const { error } = await (await sb()).auth.updateUser({ password: d.password });
    if (error) throw error;
    out.innerHTML = notice('ok', 'Hasło zostało zmienione.') + '<p class="small" style="margin-top:10px"><a href="/konto">Przejdź do konta</a></p>';
  });
}

const STATUS = { nowe: 'Oczekuje na płatność', oplacone: 'Opłacone', w_druku: 'W druku', wyslane: 'Wysłane', dostarczone: 'Dostarczone', anulowane: 'Anulowane', zwrocone: 'Zwrócone' };

async function viewAccount() {
  if (!cfg.authReady) {
    root.innerHTML = card('Moje konto', '', `${notice('info', 'Logowanie będzie dostępne po podłączeniu bazy danych (Supabase).')}
      ${window.PT_OFFLINE_SITE ? '<p class="small" style="margin-top:14px">W wersji podglądowej możesz obejrzeć <a href="/admin">panel admina z przykładowymi danymi</a>.</p>' : ''}`);
    return;
  }
  const client = await sb();
  const { data: { session } } = await client.auth.getSession();
  if (!session) { go(`/logowanie?next=${encodeURIComponent('/konto')}`); return; }
  const user = session.user;
  const { data: profile, error: profileError } = await client.from('profiles').select('full_name, is_admin').eq('id', user.id).maybeSingle();
  if (profileError) console.error('[konto] profil:', profileError.message);
  const { data: orders } = await client.from('orders').select('number, created_at, status, total_grosze, items').order('created_at', { ascending: false });
  root.style.display = 'block';
  root.innerHTML = `
    <h1 style="font-family:Anton,sans-serif;font-weight:400;font-size:44px;margin:0 0 20px">Moje konto</h1>
    ${profileError ? notice('err', `Nie udało się odczytać profilu: ${profileError.message}`) : ''}
    <div class="two-col">
      <div class="card"><h2 style="margin-top:0;font-size:20px">Moje zamówienia</h2>
        ${orders && orders.length ? `<ul class="order-list">${orders.map((o) => `<li><span><strong>Nr ${o.number}</strong> · ${new Date(o.created_at).toLocaleDateString('pl-PL')}<br><span class="small">${(o.items || []).length} album(y)</span></span>
          <span style="text-align:right"><span class="badge">${STATUS[o.status] || esc(o.status)}</span><br><strong>${(o.total_grosze / 100).toFixed(2).replace('.', ',')} zł</strong></span></li>`).join('')}</ul>`
          : '<p class="small">Nie masz jeszcze zamówień. <a href="/">Zaprojektuj pierwszy album</a>.</p>'}
      </div>
      <div style="display:flex;flex-direction:column;gap:24px">
        <form class="form card" id="profileForm" style="max-width:none"><h2 style="margin:0;font-size:20px">Dane</h2>
          <label>E-mail<input value="${esc(user.email)}" disabled></label>
          <label>Imię<input name="full_name" maxlength="120" value="${esc(profile?.full_name || '')}"></label>
          <div data-msg role="status" aria-live="polite"></div>
          <button class="s-btn" type="submit">Zapisz</button>
        </form>
        <form class="form card" id="passForm" style="max-width:none"><h2 style="margin:0;font-size:20px">Zmień hasło</h2>
          <label>Nowe hasło <span class="opt">(min. 8 znaków)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
          <div data-msg role="status" aria-live="polite"></div>
          <button class="s-btn" type="submit">Zmień hasło</button>
        </form>
        <div class="card" style="display:flex;flex-wrap:wrap;gap:10px">
          ${profile?.is_admin ? '<a class="s-btn s-btn-primary" href="/admin">Panel admina</a>' : ''}
          <button class="s-btn" type="button" id="logoutBtn">Wyloguj się</button>
        </div>
      </div>
    </div>`;
  bindForm('profileForm', async (d, out) => {
    const { error } = await client.from('profiles').update({ full_name: d.full_name.trim().slice(0, 120) }).eq('id', user.id);
    if (error) throw error;
    out.innerHTML = notice('ok', 'Zapisano.');
  });
  bindForm('passForm', async (d, out, form) => {
    if (d.password.length < 8) { out.innerHTML = notice('err', 'Hasło musi mieć co najmniej 8 znaków.'); return; }
    const { error } = await client.auth.updateUser({ password: d.password });
    if (error) throw error;
    form.reset();
    out.innerHTML = notice('ok', 'Hasło zostało zmienione.');
  });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await client.auth.signOut();
    window.PT.renderChrome();
    go('/');
  });
}

// Link z maila Supabase (potwierdzenie konta, reset hasła, zmiana e-maila) – działa na każdym urządzeniu
async function viewCallback() {
  root.innerHTML = card('Chwileczkę…', 'Sprawdzamy link z e-maila.', '');
  const q = params();
  const tokenHash = q.get('token_hash'), type = q.get('type');
  const next = safeNext(q.get('next'));
  try {
    const client = await sb();
    let error = null;
    if (tokenHash && type) ({ error } = await client.auth.verifyOtp({ token_hash: tokenHash, type }));
    else if (q.get('code')) ({ error } = await client.auth.exchangeCodeForSession(q.get('code')));
    else error = new Error('brak tokenu');
    if (error) throw error;
    window.PT.renderChrome();
    go(next);
  } catch {
    root.innerHTML = card('Link wygasł', '', `${notice('err', 'Ten link jest nieważny albo już został użyty. Zaloguj się albo poproś o nowy link.')}
      <p class="small" style="margin-top:14px"><a href="/logowanie">Zaloguj się</a> · <a href="/nie-pamietam-hasla">Nowy link do zmiany hasła</a></p>`);
  }
}

const VIEWS = { '/auth/callback': viewCallback, '/logowanie': viewLogin, '/rejestracja': viewRegister, '/nie-pamietam-hasla': viewReset, '/konto/nowe-haslo': viewNewPassword, '/konto': viewAccount };
const TITLES = { '/auth/callback': 'Logowanie', '/logowanie': 'Logowanie', '/rejestracja': 'Rejestracja', '/nie-pamietam-hasla': 'Reset hasła', '/konto/nowe-haslo': 'Nowe hasło', '/konto': 'Moje konto' };

async function render() {
  root.style.display = '';
  cfg = await window.PT.getConfig();
  const p = path();
  document.title = `${TITLES[p] || 'Konto'} – PatternTo`;
  // Zalogowany użytkownik nie musi widzieć formularzy logowania
  if (cfg.authReady && (p === '/logowanie' || p === '/rejestracja')) {
    const s = await window.PT.getSession();
    if (s) { go(safeNext(params().get('next'))); return; }
  }
  (VIEWS[p] || viewLogin)();
  if (!cfg.authReady && p !== '/konto') {
    const f = root.querySelector('form');
    f?.insertAdjacentHTML('afterbegin', notice('info', 'Logowanie będzie dostępne po podłączeniu bazy danych (Supabase).'));
  }
}

window.PTAuth = { render };
render();
})();
