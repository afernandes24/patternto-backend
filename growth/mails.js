// growth/mails.js – newsletter (zapis z potwierdzeniem), seria powitalna z kodem „drugi album −10%”,
// newsletter co tydzień („Kierunek tygodnia”) i mail po zakupie. Jak w Aktach, dla albumów.
import fs from 'fs/promises';
import path from 'path';
import { sendEmail, layout } from '../mailer.js';
import { starsHtml } from './reviews.js';
import {
  db, siteUrl, esc, zl, warsawNow, warsawDate, getSetting, personalCode, marketingAllowance, COUNTRIES_PL, COUNTRY_GEN, getAdmins, isAdminOrder,
} from './core.js';

export const CONSENT_TEXT = 'Chcę dostawać newsletter PatternTo z inspiracjami na albumy z podróży, promocjami i kodami rabatowymi na podany adres e-mail. Mogę wypisać się w każdej chwili.';
const SIGNATURE = process.env.FOLLOWUP_SIGNATURE || 'Aleksander';
const SELLER = 'PatternTo · Aleksander Fernandes, ul. Ogrodowa 43G, 81-198 Mosty';
const DAYS = ['', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
export const dayName = (d) => DAYS[d] ?? '';
const P = (t) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;">${t}</p>`;
const unsubUrl = (token) => `${siteUrl()}/newsletter/wypisz?token=${encodeURIComponent(token)}`;
const footer = (token, why = 'zapisałeś(-aś) się do newslettera PatternTo') =>
  `Dostajesz tę wiadomość, bo ${why}.${token ? ` <a href="${unsubUrl(token)}" style="color:#6E5A53">Wypisz się</a>.` : ''}<br>${esc(SELLER)}`;
const sign = () => `<p style="margin:18px 0 0;font-size:15px;line-height:1.5;"><span style="font-family:Georgia,serif;font-size:20px;font-style:italic">${esc(SIGNATURE)}</span><br><span style="color:#8A7770;font-size:13px">PatternTo</span></p>`;
function codeBox(title, code, note) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0"><tr><td style="background:#FBE4EA;border:2px dashed #C47A8E;border-radius:14px;padding:20px;text-align:center;">
    <p style="margin:0;font-size:12px;letter-spacing:1px;color:#C47A8E;">${esc(title)}</p>
    <p style="margin:10px 0 8px;font-family:'Courier New',monospace;font-size:26px;letter-spacing:4px;font-weight:bold;color:#45332E;">${esc(code)}</p>
    ${note ? `<p style="margin:0;font-size:12px;color:#6E5A53;">${note}</p>` : ''}
  </td></tr></table>`;
}
const fmtDay = (d) => new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', timeZone: 'Europe/Warsaw' }).format(d);

// ── Subskrybenci ───────────────────────────────────────────────────────────
export async function getSubscribers(confirmedOnly = true) {
  let q = db().from('newsletter_subscribers').select('email, token, status, confirmed_at, created_at').order('created_at').limit(50000);
  if (confirmedOnly) q = q.eq('status', 'confirmed');
  const { data } = await q;
  return data || [];
}
const sentOnce = async (campaign, email) => {
  const { error } = await db().from('newsletter_sends').insert({ campaign, email: email.toLowerCase() });
  return !error;
};
const unsend = (campaign, email) => db().from('newsletter_sends').delete().eq('campaign', campaign).eq('email', email.toLowerCase());

// ── Zapis i potwierdzenie ─────────────────────────────────────────────────
export async function subscribe(email, source) {
  const a = db();
  email = String(email).trim().toLowerCase();
  const { data: ex } = await a.from('newsletter_subscribers').select('id, status, token').eq('email', email).maybeSingle();
  if (ex?.status === 'confirmed') return { already: true };
  let token = ex?.token;
  if (ex) await a.from('newsletter_subscribers').update({ status: 'pending', consent_text: CONSENT_TEXT, consent_at: new Date().toISOString(), source: source || null, unsubscribed_at: null }).eq('id', ex.id);
  else {
    const { data, error } = await a.from('newsletter_subscribers').insert({ email, consent_text: CONSENT_TEXT, source: source || null }).select('token').single();
    if (error) throw new Error(error.message);
    token = data.token;
  }
  const s = await getSetting('newsletter', { welcomePercent: 10 });
  const url = `${siteUrl()}/newsletter/potwierdz?token=${token}`;
  const html = layout({
    eyebrow: 'Newsletter PatternTo', title: 'Potwierdź zapis',
    body: P(`Kliknij przycisk, żeby potwierdzić zapis do newslettera. Zaraz potem dostaniesz kod <strong>−${s.welcomePercent}% na drugi album</strong>.`) + P('<span style="color:#8A7770;font-size:13px">Jeśli to nie Ty – zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy nic więcej.</span>'),
    button: { href: url, label: 'Potwierdzam zapis' },
    footer: footer(null, 'ktoś podał ten adres w formularzu na patternto.pl'),
  });
  await sendEmail(email, `Potwierdź zapis – i odbierz −${s.welcomePercent}% na drugi album`, html, undefined, 'system');
  return { ok: true };
}

/** Kod powitalny: drugi album −X%, jeden raz, ważny N dni od potwierdzenia. */
export async function ensureWelcomeCode(email, confirmedAt) {
  const s = await getSetting('newsletter', { welcomePercent: 10, welcomeDays: 30 });
  const code = personalCode('DRUGI', email);
  const until = new Date(new Date(confirmedAt || Date.now()).getTime() + s.welcomeDays * 864e5);
  const { data: ex } = await db().from('discount_codes').select('code, valid_until, used, max_uses').eq('code', code).maybeSingle();
  if (!ex) {
    const { error } = await db().from('discount_codes').insert({ code, second_percent: s.welcomePercent, min_items: 2, max_uses: 1, valid_until: warsawDate(until), active: true, note: `Newsletter – kod powitalny ${email}` });
    if (error) throw new Error(error.message);
  }
  return { code, percent: s.welcomePercent, until: ex?.valid_until ? new Date(ex.valid_until) : until };
}

export function welcomeMail(step, sub, w) {
  const link = `${siteUrl()}/?kod=${encodeURIComponent(w.code)}&utm_source=newsletter&utm_medium=email&utm_campaign=seria-${step}`;
  if (step === 1) {
    return {
      subject: `Twój kod: drugi album −${w.percent}% 🎁`,
      html: layout({
        eyebrow: 'Witaj w newsletterze', title: 'Dziękujemy za zapis!',
        body: P('Od teraz raz w tygodniu dostaniesz od nas inspirację: kierunek tygodnia, pomysły na album i kod rabatowy.')
          + P(`Na start mamy dla Ciebie prezent – przy zamówieniu dwóch albumów <strong>drugi jest o ${w.percent}% tańszy</strong>. Zrób album z ostatniego wyjazdu i drugi – dla mamy, przyjaciółki albo z innej podróży.`)
          + codeBox(`TWÓJ KOD · DRUGI ALBUM −${w.percent}% · DO ${fmtDay(w.until).toUpperCase()}`, w.code, 'Kod wpisze się sam, jeśli wejdziesz przez przycisk poniżej. Jeden raz, tylko dla Ciebie.')
          + P('Masz pytanie albo pomysł na album? Po prostu odpisz na tego maila.') + sign(),
        button: { href: link, label: 'Zaprojektuj album' },
        footer: footer(sub.token),
      }),
    };
  }
  return {
    subject: `Twój kod −${w.percent}% na drugi album wygasa ${fmtDay(w.until)} ⏳`,
    html: layout({
      eyebrow: 'Przypomnienie', title: 'Kod wciąż na Ciebie czeka',
      body: P(`Krótkie przypomnienie: Twój kod <strong>${esc(w.code)}</strong> (drugi album −${w.percent}%) działa do <strong>${fmtDay(w.until)}</strong>.`)
        + P('Pomysł: jeden album z całej podróży, drugi tylko z najlepszymi zdjęciami – na prezent. Albo dwa kraje z jednego lata.')
        + codeBox(`DRUGI ALBUM −${w.percent}%`, w.code, 'Działa przy dwóch albumach w koszyku.') + sign(),
      button: { href: link, label: 'Wracam do projektowania' },
      footer: footer(sub.token),
    }),
  };
}

export async function confirm(token) {
  if (!/^[0-9a-f-]{36}$/i.test(String(token))) return null;
  const a = db();
  const { data: sub } = await a.from('newsletter_subscribers').select('id, email, status, token, confirmed_at').eq('token', token).maybeSingle();
  if (!sub) return null;
  let just = false;
  if (sub.status !== 'confirmed') {
    const { data } = await a.from('newsletter_subscribers').update({ status: 'confirmed', confirmed_at: new Date().toISOString(), unsubscribed_at: null }).eq('id', sub.id).neq('status', 'confirmed').select('id');
    just = Boolean(data?.length);
  }
  const w = await ensureWelcomeCode(sub.email, sub.confirmed_at || new Date());
  if (just && (await sentOnce('SERIA-1', sub.email))) {
    const mail = welcomeMail(1, sub, w);
    if (!(await sendEmail(sub.email, mail.subject, mail.html, undefined, 'system'))) await unsend('SERIA-1', sub.email);
  }
  return { email: sub.email, just, code: w.code, percent: w.percent, until: warsawDate(w.until) };
}

export async function unsubscribe(token) {
  if (!/^[0-9a-f-]{36}$/i.test(String(token))) return false;
  const { data } = await db().from('newsletter_subscribers').update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() }).eq('token', token).select('id');
  return Boolean(data?.length);
}

/** Seria: przypomnienie o kodzie tydzień przed końcem (tylko gdy kod nieużyty). */
export async function runWelcomeSeries(limit = 20) {
  const a = db();
  const [subs, sends] = await Promise.all([getSubscribers(true), a.from('newsletter_sends').select('campaign, email').in('campaign', ['SERIA-1', 'SERIA-2']).limit(50000)]);
  if (sends.error) return { ready: false, sent: 0 };
  const got = (c) => new Set((sends.data || []).filter((r) => r.campaign === c).map((r) => String(r.email).toLowerCase()));
  const s1 = got('SERIA-1'), s2 = got('SERIA-2');
  const set = await getSetting('newsletter', { welcomeDays: 30 });
  let budget = Math.min(limit, await marketingAllowance()), sent = 0;
  for (const sub of subs) {
    if (budget <= 0) break;
    const e = sub.email.toLowerCase();
    if (!s1.has(e) || s2.has(e) || !sub.confirmed_at) continue;
    const age = Date.now() - new Date(sub.confirmed_at).getTime();
    if (age < Math.max(3, set.welcomeDays - 7) * 864e5 || age > set.welcomeDays * 864e5) continue;
    const code = personalCode('DRUGI', e);
    const { data: dc } = await a.from('discount_codes').select('used, max_uses, active, valid_until').eq('code', code).maybeSingle();
    if (!dc || !dc.active || (dc.max_uses != null && dc.used >= dc.max_uses)) continue;
    if (!(await sentOnce('SERIA-2', e))) continue;
    budget--;
    const mail = welcomeMail(2, sub, { code, percent: (await getSetting('newsletter', { welcomePercent: 10 })).welcomePercent, until: new Date(dc.valid_until) });
    if (await sendEmail(sub.email, mail.subject, mail.html, undefined, 'marketing')) sent++;
    else await unsend('SERIA-2', e);
  }
  return { ready: true, sent };
}

// ── Newsletter co tydzień: „Kierunek tygodnia” ────────────────────────────
const WEEKLY_DEFAULTS = { auto: false, dow: 4, hour: 18, kind: 'second', percent: 10, min: 2, code: '' };
export const getWeeklySettings = () => getSetting('weekly', WEEKLY_DEFAULTS);
export const weekKey = (at = new Date()) => { const w = warsawNow(at); return `TYDZIEN-${w.year}-${String(w.week).padStart(2, '0')}`; };
// Kod ważny do niedzieli; wysłany w weekend – do niedzieli za tydzień (żeby był czas go użyć)
function sundayEnd(at = new Date()) {
  const w = warsawNow(at);
  return new Date(at.getTime() + (7 - w.dow + (w.dow >= 6 ? 7 : 0)) * 864e5);
}
const DEST_ROTATION = ['IT', 'GR', 'HR', 'ES', 'PT', 'FR', 'ME', 'AT', 'CZ', 'NL', 'NO', 'MT', 'CY', 'AL', 'DE', 'GB', 'TR', 'BG', 'HU', 'IS'];
const TIPS = [
  ['Wybierz zdjęcia od razu po powrocie', 'Najłatwiej zrobić album, póki wszystko pamiętasz. Zrób w telefonie folder „Do albumu” i wrzucaj tam najlepsze ujęcia jeszcze w drodze powrotnej.'],
  ['Mniej znaczy więcej', 'Na jednej stronie 1–3 zdjęcia wyglądają lepiej niż 6 małych. Duże zdjęcie z widokiem, obok dwa detale – i strona od razu oddycha.'],
  ['Szczegóły opowiadają historię', 'Oprócz widoków zrób zdjęcie biletu, menu z knajpki, mapy czy szyldu. W albumie takie drobiazgi przywołują najwięcej wspomnień.'],
  ['Dopisz dwa zdania', 'Pod zdjęciem z kolacji wpisz, co jedliście i kto się śmiał najgłośniej. Za kilka lat to właśnie te podpisy będziesz czytać najchętniej.'],
  ['Ułóż zdjęcia po kolei', 'Album czyta się jak książkę: od wyjazdu do powrotu. Najprościej ułożyć zdjęcia po dacie – edytor sam podpowie, gdzie są puste ramki.'],
  ['Złota godzina', 'Najładniejsze zdjęcia wychodzą godzinę po wschodzie i godzinę przed zachodem słońca. Na okładkę wybierz właśnie takie – ciepłe i miękkie.'],
  ['Album jako prezent', 'Wspólny wyjazd? Zrób dwa albumy – jeden dla siebie, drugi dla osoby, z którą podróżowałeś(-aś). Drugi album z kodem tygodnia wychodzi taniej.'],
  ['Telefon wystarczy', 'Zdjęcia z telefonu w zupełności wystarczą do druku. Edytor ostrzeże, jeśli któreś jest za małe na wybraną ramkę.'],
];
const INTROS = [
  (n) => `Ten tydzień należy do <strong>${n}</strong>. Jeśli masz w telefonie zdjęcia z takiego wyjazdu – to znak, żeby wreszcie zrobić z nich album.`,
  (n) => `Kierunek tygodnia: <strong>${n}</strong>. Poniżej gotowe okładki, pomysł na album i kod, który działa do niedzieli.`,
  (n) => `Długie wieczory sprzyjają wspominaniu wakacji. W tym tygodniu na tapecie: <strong>${n}</strong>.`,
  (n) => `Pytacie, od czego zacząć album. Moja odpowiedź na ten tydzień: od zdjęć z kierunku <strong>${n}</strong> – i od jednej mocnej okładki.`,
];

async function readyCovers(dataDir) {
  try { return JSON.parse(await fs.readFile(path.join(dataDir, 'gotowe-okladki.json'), 'utf8')).filter((c) => c.active !== false); } catch { return []; }
}
export async function weeklyDest(key, dataDir) {
  const covers = await readyCovers(dataDir);
  const withCovers = [...new Set(covers.map((c) => c.country))].filter((c) => COUNTRIES_PL[c]);
  const list = withCovers.length >= 3 ? withCovers : DEST_ROTATION;
  const n = Number(key.slice(-2)) || 0;
  const dest = list[n % list.length];
  return { dest, covers: covers.filter((c) => c.country === dest).sort((x, y) => (x.order || 0) - (y.order || 0)).slice(0, 3) };
}

/** Kod do newslettera: stały kod z ustawień albo kod tygodnia (tworzony przy wysyłce, ważny do niedzieli). */
export async function weeklyPromo(key, s, create) {
  if (s.code) {
    const { data } = await db().from('discount_codes').select('*').eq('code', String(s.code).toUpperCase()).maybeSingle();
    if (!data || !data.active) return null;
    const label = data.second_percent ? `drugi album −${data.second_percent}%` : data.percent ? `−${data.percent}%${data.min_items > 1 ? ` od ${data.min_items} albumów` : ''}` : `−${zl(data.amount_grosze)}`;
    return { code: data.code, label, until: data.valid_until ? fmtDay(new Date(data.valid_until)) : null };
  }
  const until = sundayEnd();
  const code = `TYDZIEN${key.slice(-2)}`;
  const second = s.kind !== 'percent';
  const percent = Math.min(90, Math.max(5, Number(s.percent) || 10));
  const min = second ? 2 : Math.max(1, Number(s.min) || 1);
  if (create) {
    const { error } = await db().from('discount_codes').upsert({
      code, percent: second ? null : percent, amount_grosze: null, second_percent: second ? percent : null, min_items: min,
      valid_until: warsawDate(until), active: true, note: `Newsletter – kod tygodnia ${key}`,
    }, { onConflict: 'code' });
    if (error) { console.error('[newsletter] kod tygodnia', error.message); return null; }
  }
  return { code, label: second ? `drugi album −${percent}%` : `−${percent}%${min > 1 ? ` od ${min} albumów` : ''}`, until: `niedzieli (${fmtDay(until)})` };
}

export function weeklyHtml(sub, key, info, promo) {
  const n = Number(key.slice(-2)) || 0;
  const { dest, covers } = info;
  const name = COUNTRIES_PL[dest] || dest, gen = COUNTRY_GEN[dest] || name;
  const [tipTitle, tipText] = TIPS[n % TIPS.length];
  const camp = key.toLowerCase();
  const q = `${promo ? `kod=${encodeURIComponent(promo.code)}&` : ''}utm_source=newsletter&utm_medium=email&utm_campaign=${camp}`;
  const destLink = `${siteUrl()}/okladka?kraj=${dest}&strony=30&${q}`;
  const coverCells = covers.map((c) => `<td style="width:33%;padding:6px;vertical-align:top;text-align:center"><a href="${destLink}" style="text-decoration:none;color:#45332E"><img src="${esc(`${siteUrl()}/assets/gotowe-okladki/${encodeURIComponent(c.file)}`)}" alt="${esc(c.name)}" width="160" style="width:100%;max-width:160px;border-radius:8px;display:block;margin:0 auto 6px;border:1px solid #E0D3CB"><span style="font-size:12px;color:#6E5A53">${esc(c.name)}</span></a></td>`).join('');
  const offer = promo
    ? codeBox(`KOD TYGODNIA DLA SUBSKRYBENTÓW${promo.until ? ` · DO ${promo.until.toUpperCase()}` : ''}`, promo.code, `${esc(promo.label.charAt(0).toUpperCase() + promo.label.slice(1))}. Kod wpisze się sam, jeśli wejdziesz przez link z tego maila.`)
    : '';
  const html = layout({
    eyebrow: `Kierunek tygodnia · ${name}`, title: `Album z ${gen}?`,
    body: `<div style="display:none;max-height:0;overflow:hidden">Kierunek tygodnia: ${esc(name)}${promo ? ` + ${esc(promo.label)}` : ''}</div>`
      + P('Cześć!') + P(INTROS[n % INTROS.length](esc(name)))
      + (coverCells ? `<p style="margin:16px 0 4px;font-size:13px;color:#6E5A53;text-align:center">Gotowe okładki – wybierz jedną albo zaprojektuj własną:</p><table role="presentation" width="100%" style="border-collapse:collapse"><tr>${coverCells}</tr></table>` : '')
      + offer
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0"><tr><td style="border-left:3px solid #F2BCC9;padding:4px 0 4px 14px;"><p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;color:#C47A8E;">PORADA: ${esc(tipTitle.toUpperCase())}</p><p style="margin:0;font-size:15px;line-height:1.6;">${esc(tipText)}</p></td></tr></table>`
      + P('Masz pytanie albo chcesz pokazać swój album? Odpisz – czytam wszystko sam.') + sign(),
    button: { href: destLink, label: `Zrób album z ${gen}` },
    footer: footer(sub.token),
  });
  const subjects = [`Kierunek tygodnia: ${name} ✈️`, `${name} w albumie? Mamy pomysł`, `Ten tydzień: album z ${gen}`, `Wspomnienia z ${gen} zasługują na książkę`];
  return { subject: subjects[n % subjects.length] + (promo ? ` + ${promo.label}` : ''), html };
}

export async function sendWeekly({ key, settings, limit, confirmedBefore, dataDir }) {
  const a = db();
  const [subs, info, promo, sent] = await Promise.all([getSubscribers(true), weeklyDest(key, dataDir), weeklyPromo(key, settings, true), a.from('newsletter_sends').select('email').eq('campaign', key).limit(50000)]);
  if (sent.error) return { ready: false, sent: 0, failed: 0, left: 0 };
  const done = new Set((sent.data || []).map((r) => String(r.email).toLowerCase()));
  // Świeżo zapisani (2 dni) właśnie dostali kod powitalny – newsletter dostaną od kolejnego tygodnia
  const todo = subs.filter((s) => !done.has(s.email.toLowerCase()) && !(confirmedBefore && s.confirmed_at && new Date(s.confirmed_at).getTime() > confirmedBefore));
  let ok = 0, failed = 0, budget = Math.min(limit, await marketingAllowance());
  for (const s of todo) {
    if (budget <= 0) break;
    if (!(await sentOnce(key, s.email))) continue;
    budget--;
    const mail = weeklyHtml(s, key, info, promo);
    if (await sendEmail(s.email, mail.subject, mail.html, undefined, 'marketing')) ok++;
    else { failed++; await unsend(key, s.email); if (failed >= 3 && !ok) break; }
    await new Promise((r) => setTimeout(r, 400));
  }
  return { ready: true, sent: ok, failed, left: Math.max(0, todo.length - ok) };
}

// ── Mail po zakupie (kilka dni po wysyłce albumu) ─────────────────────────
const FOLLOW_DEFAULTS = { auto: false, days: 7, code: '' };
export const getFollowupSettings = () => getSetting('followup', FOLLOW_DEFAULTS);

export async function followupHtml(order, settings, subToken) {
  let promo = null;
  if (settings.code && subToken) {
    const { data } = await db().from('discount_codes').select('*').eq('code', String(settings.code).toUpperCase()).maybeSingle();
    if (data?.active) promo = { code: data.code, label: data.second_percent ? `drugi album −${data.second_percent}%` : data.percent ? `−${data.percent}% na kolejny album` : `−${zl(data.amount_grosze)} na kolejny album` };
  }
  const first = String(order.full_name || '').split(' ')[0];
  const dests = [...new Set((order.items || []).map((i) => COUNTRY_GEN[i.dest] || COUNTRIES_PL[i.dest] || i.dest))];
  const what = dests.length ? `album z ${dests.join(' i z ')}` : 'Twój album';
  const q = `${promo ? `kod=${encodeURIComponent(promo.code)}&` : ''}utm_source=mail&utm_medium=email&utm_campaign=po-zakupie`;
  return {
    subject: `Jak wyszedł ${what}? 📖`,
    html: layout({
      eyebrow: `Zamówienie nr ${order.number}`, title: `${first ? `${esc(first)}, j` : 'J'}ak wyszedł album?`,
      body: P(`Mam nadzieję, że ${esc(what)} już do Ciebie dotarł i wygląda tak, jak go sobie wyobrażałeś(-aś).`)
        + P('Będzie mi bardzo miło, jeśli ocenisz album – kilka zdań i, jeśli chcesz, zdjęcie albumu. Każda opinia pomaga nam robić lepsze albumy, a innym zdecydować się na swój. W podziękowaniu wyślę Ci kod rabatowy na kolejny album.')
        + starsHtml(order.email, order.number)
        + P('Coś jest nie tak z wydrukiem? Napisz od razu – wszystko naprawimy.')
        + (promo ? codeBox('NA KOLEJNĄ PODRÓŻ', promo.code, `${esc(promo.label.charAt(0).toUpperCase() + promo.label.slice(1))}. Kod wpisze się sam po kliknięciu przycisku.`) : '')
        + sign(),
      button: { href: `${siteUrl()}/?${q}`, label: promo ? 'Zrób kolejny album' : 'Odwiedź PatternTo' },
      footer: subToken ? footer(subToken, 'zamówiłeś(-aś) album w PatternTo i zapisałeś(-aś) się do newslettera') : `Dostajesz tę wiadomość, bo zamówiłeś(-aś) album w PatternTo.<br>${esc(SELLER)}`,
    }),
  };
}

/** Zamówienia czekające na maila po zakupie: wysłane/dostarczone, minęło X dni od płatności. */
export async function getFollowupQueue(days) {
  const a = db();
  const { data, error } = await a.from('orders').select('id, number, email, full_name, items, status, paid_at, updated_at, created_at, user_id, followup_sent_at').in('status', ['wyslane', 'dostarczone']).order('created_at', { ascending: false }).limit(1000);
  if (error) return { ready: false, pending: [], sent: [] };
  const admins = await getAdmins();
  const rows = (data || []).filter((o) => !isAdminOrder(o, admins));
  const cut = Date.now() - days * 864e5;
  return {
    ready: true,
    pending: rows.filter((o) => !o.followup_sent_at && new Date(o.paid_at || o.updated_at || o.created_at).getTime() <= cut),
    sent: rows.filter((o) => o.followup_sent_at).sort((x, y) => String(y.followup_sent_at).localeCompare(String(x.followup_sent_at))).slice(0, 50),
  };
}
export async function sendFollowups({ settings, limit = 20, minDays }) {
  const a = db();
  const q = await getFollowupQueue(minDays ?? settings.days);
  if (!q.ready) return { ready: false, sent: 0 };
  const subs = new Map((await getSubscribers(true)).map((s) => [s.email.toLowerCase(), s.token]));
  let sent = 0, budget = Math.min(limit, await marketingAllowance());
  const seen = new Set();
  for (const o of q.pending) {
    if (budget <= 0) break;
    const e = String(o.email).toLowerCase();
    if (seen.has(e)) { await a.from('orders').update({ followup_sent_at: new Date().toISOString() }).eq('id', o.id); continue; } // jeden mail na osobę
    seen.add(e);
    const { data: claimed } = await a.from('orders').update({ followup_sent_at: new Date().toISOString() }).eq('id', o.id).is('followup_sent_at', null).select('id');
    if (!claimed?.length) continue;
    budget--;
    const mail = await followupHtml(o, settings, subs.get(e));
    if (await sendEmail(o.email, mail.subject, mail.html, undefined, 'marketing')) sent++;
    else await a.from('orders').update({ followup_sent_at: null }).eq('id', o.id);
  }
  return { ready: true, sent, left: Math.max(0, q.pending.length - sent) };
}

// ── Automat: co 15 minut (serwer działa cały czas na Railway) ─────────────
export function startMailScheduler(dataDir) {
  const tick = async () => {
    if (!db()) return;
    try {
      const w = await getWeeklySettings();
      const now = warsawNow();
      if (w.ready && w.auto && now.dow * 24 + now.hour >= w.dow * 24 + w.hour) {
        const r = await sendWeekly({ key: weekKey(), settings: w, limit: 40, confirmedBefore: Date.now() - 2 * 864e5, dataDir });
        if (r.sent || r.failed) console.log('[newsletter] tydzień', r);
      }
    } catch (e) { console.error('[newsletter] tydzień', e.message); }
    try { const r = await runWelcomeSeries(); if (r.sent) console.log('[newsletter] seria', r); } catch (e) { console.error('[newsletter] seria', e.message); }
    try {
      const f = await getFollowupSettings();
      if (f.ready && f.auto) { const r = await sendFollowups({ settings: f }); if (r.sent) console.log('[maile] po zakupie', r); }
    } catch (e) { console.error('[maile] po zakupie', e.message); }
  };
  setTimeout(tick, 60 * 1000);
  return setInterval(tick, 15 * 60 * 1000);
}
