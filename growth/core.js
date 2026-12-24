// growth/core.js – wspólne narzędzia dla statystyk, newslettera, maili i ewidencji (jak w Aktach).
import crypto from 'crypto';
import { getAdminClient } from '../shop-api.js';
import { setEmailHook } from '../mailer.js';

export const db = () => getAdminClient();
export const siteUrl = () => (process.env.PUBLIC_SITE_URL || process.env.PUBLIC_BASE_URL || 'https://patternto.pl').replace(/\/$/, '');
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const zl = (g) => `${(Number(g || 0) / 100).toFixed(2).replace('.', ',')} zł`;
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || ''));
export const H = 36e5;

import { readFileSync } from 'fs';
// Nazwy krajów (PL) – baza świata ze store/kraje.json
export const COUNTRIES_PL = { ...Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('../store/kraje.json', import.meta.url)))).map(([k, v]) => [k, v[0]])), US: 'USA', ZZ: 'Święta i okazje' };
// Kraje w dopełniaczu – „Album z Włoch”
export const COUNTRY_GEN = { AL: 'Albanii', AD: 'Andory', AT: 'Austrii', BE: 'Belgii', BA: 'Bośni i Hercegowiny', BG: 'Bułgarii', HR: 'Chorwacji', CY: 'Cypru', ME: 'Czarnogóry', CZ: 'Czech', DK: 'Danii', EE: 'Estonii', FI: 'Finlandii', FR: 'Francji', GR: 'Grecji', ES: 'Hiszpanii', NL: 'Holandii', IE: 'Irlandii', IS: 'Islandii', LT: 'Litwy', LU: 'Luksemburga', LV: 'Łotwy', MK: 'Macedonii Północnej', MT: 'Malty', MC: 'Monako', DE: 'Niemiec', NO: 'Norwegii', PL: 'Polski', PT: 'Portugalii', RO: 'Rumunii', RS: 'Serbii', SK: 'Słowacji', SI: 'Słowenii', CH: 'Szwajcarii', SE: 'Szwecji', TR: 'Turcji', HU: 'Węgier', GB: 'Wielkiej Brytanii', IT: 'Włoch' };

export const PAID = ['oplacone', 'w_druku', 'wyslane', 'dostarczone', 'zwrocone'];

// ── Czas polski ────────────────────────────────────────────────────────────
const WAW = { timeZone: 'Europe/Warsaw' };
export const warsawDate = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { ...WAW, year: 'numeric', month: '2-digit', day: '2-digit' }).format(typeof d === 'string' ? new Date(d) : d);
export const hourOf = (iso) => Number(new Date(iso).toLocaleString('en-GB', { ...WAW, hour: '2-digit', hour12: false })) % 24;
export const weekdayOf = (iso) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(new Date(iso).toLocaleString('en-US', { ...WAW, weekday: 'short' }));
/** Numer tygodnia ISO, dzień tygodnia (1–7) i godzina w Polsce. */
export function warsawNow(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { ...WAW, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(at).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)));
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dow);
  const week = Math.ceil(((d - new Date(Date.UTC(d.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7);
  return { year: d.getUTCFullYear(), week, dow, hour: Number(p.hour) % 24 };
}
/** Początek bieżącego kwartału (czas polski) jako data RRRR-MM-DD. */
export function quarterStart(at = new Date()) {
  const [y, m] = warsawDate(at).split('-').map(Number);
  return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
}
// Limit działalności nierejestrowanej: 225% płacy minimalnej na kwartał (2026: 4806 zł → 10 813,50 zł)
export const QUARTER_LIMIT_GROSZE = Number(process.env.QUARTER_LIMIT_GROSZE || 1081350);

// ── Ustawienia (tabela settings: key → value jsonb) ────────────────────────
export async function getSetting(key, defaults = {}) {
  const a = db(); if (!a) return { ...defaults, ready: false };
  const { data, error } = await a.from('settings').select('value').eq('key', key).maybeSingle();
  return { ...defaults, ...(data?.value || {}), ready: !error };
}
export async function setSetting(key, value) {
  const { error } = await db().from('settings').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// ── Admini (ich zamówienia i wejścia to testy – nie są liczone) ───────────
let adminsCache = { at: 0, ids: new Set(), emails: new Set() };
export async function getAdmins() {
  if (Date.now() - adminsCache.at < 5 * 60 * 1000) return adminsCache;
  const { data } = await db().from('profiles').select('id, email').eq('is_admin', true);
  adminsCache = { at: Date.now(), ids: new Set((data || []).map((p) => p.id)), emails: new Set((data || []).map((p) => String(p.email || '').toLowerCase())) };
  return adminsCache;
}
export const isAdminOrder = (o, admins) => Boolean(o && ((o.user_id && admins.ids.has(o.user_id)) || admins.emails.has(String(o.email || '').toLowerCase())));

// ── Wszystkie wiersze (Supabase oddaje najwyżej 1000 na raz) ───────────────
export async function allRows(build, max = 200000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) return { data: null, error };
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: out, error: null };
}

// ── Rabat za kolekcję: 2 albumy z tej samej kolekcji −10%, 3 i więcej −15% (na albumy z tej kolekcji) ──
export const collectionPercent = (n) => (n >= 3 ? 15 : n === 2 ? 10 : 0);
/** items: [{ price_grosze, collection }] → { amount, groups: [{ collection, count, percent }] } */
export function collectionDiscount(items) {
  const by = new Map();
  items.forEach((it) => { if (it.collection) by.set(it.collection, [...(by.get(it.collection) || []), it]); });
  let amount = 0; const groups = [];
  for (const [collection, list] of by) {
    const percent = collectionPercent(list.length);
    if (!percent) continue;
    amount += list.reduce((a, it) => a + Math.round((it.price_grosze * percent) / 100), 0);
    groups.push({ collection, count: list.length, percent });
  }
  return { amount, groups };
}

// ── Kody rabatowe: procent / kwota / „drugi album −X%” ────────────────────
/** Rabat „drugi album taniej”: ceny od najwyższej, co drugi album (tańszy z pary) −X%. */
export const secondItemDiscount = (prices, percent) => [...prices].sort((a, b) => b - a).reduce((s, p, i) => (i % 2 === 1 ? s + Math.round((p * percent) / 100) : s), 0);
export function codeLabel(c) {
  if (c.second_percent) return `drugi album −${c.second_percent}%`;
  if (c.percent) return `−${c.percent}%`;
  return `−${zl(c.amount_grosze)}`;
}
/** Wylicza rabat dla cen albumów (grosze). Zwraca { amount } albo { error }. */
export function codeDiscount(c, prices) {
  const n = prices.length, subtotal = prices.reduce((a, b) => a + b, 0);
  const need = c.second_percent ? Math.max(2, c.min_items || 1) : Math.max(1, c.min_items || 1);
  if (n < need) return { amount: 0, error: c.second_percent ? `Kod ${c.code} działa od ${need} albumów w koszyku – dodaj drugi album.` : `Kod ${c.code} działa od ${need} albumów w koszyku.` };
  const raw = c.second_percent ? secondItemDiscount(prices, c.second_percent) : c.percent ? Math.round((subtotal * c.percent) / 100) : c.amount_grosze;
  return { amount: Math.max(0, Math.min(subtotal - n * 100, raw)) };
}
export function codeValid(c) {
  const today = warsawDate();
  return Boolean(c && c.active && !(c.valid_until && c.valid_until < today) && !(c.max_uses != null && c.used >= c.max_uses));
}

/** Osobisty kod (zawsze ten sam dla danego maila i prefiksu). */
export function personalCode(prefix, email) {
  const h = crypto.createHash('sha256').update(`patternto-${prefix}:${String(email).toLowerCase()}`).digest('hex');
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += abc[parseInt(h.slice(i * 2, i * 2 + 2), 16) % abc.length];
  return `${prefix}${out}`;
}

// ── Limit Resend (darmowy plan: 100/dzień, 3000/miesiąc) ───────────────────
//  order     – potwierdzenia zamówień: zawsze, aż do twardego limitu dnia
//  system    – zapisy, odpowiedzi, powiadomienia: dopóki zostaje rezerwa na zamówienia
//  marketing – newsletter, seria powitalna, mail po zakupie: równomiernie, najwyżej X na godzinę
const num = (v, d) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
export const LIMITS = {
  daily: num(process.env.RESEND_DAILY_LIMIT, 100),
  monthly: num(process.env.RESEND_MONTHLY_LIMIT, 3000),
  reserve: num(process.env.EMAIL_RESERVE, 5),
  systemBuffer: 15,
  get perHour() { return num(process.env.EMAIL_MARKETING_PER_HOUR, Math.max(1, Math.floor((this.daily - this.reserve - this.systemBuffer) / 24))); },
};
let logMissing = false, blockedUntil = 0;
export async function getUsage() {
  const a = db();
  if (logMissing || !a) return { day: 0, month: 0, marketingHour: 0, ready: false };
  const now = Date.now();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const q = () => a.from('email_log').select('id', { count: 'exact', head: true }).eq('ok', true);
  const [d, m, h] = await Promise.all([
    q().gte('created_at', new Date(now - 24 * H).toISOString()),
    q().gte('created_at', monthStart),
    q().eq('kind', 'marketing').gte('created_at', new Date(now - H).toISOString()),
  ]);
  if (d.error) { if (/email_log|does not exist|schema cache/.test(d.error.message || '')) logMissing = true; return { day: 0, month: 0, marketingHour: 0, ready: false }; }
  return { day: d.count ?? 0, month: m.count ?? 0, marketingHour: h.count ?? 0, ready: true };
}
const daysLeftInMonth = () => { const n = new Date(); return Math.max(1, Math.ceil((Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) - n.getTime()) / (24 * H))); };
/** Ile maili marketingowych można wysłać TERAZ (0 = poczekaj). */
export async function marketingAllowance() {
  if (Date.now() < blockedUntil) return 0;
  const u = await getUsage();
  if (!u.ready) return 40;
  const L = LIMITS;
  return Math.max(0, Math.min(L.daily - L.reserve - L.systemBuffer - u.day, L.perHour - u.marketingHour, L.monthly - u.month - daysLeftInMonth() * (L.reserve + L.systemBuffer)));
}
export async function canSend(kind) {
  if (kind === 'marketing') return (await marketingAllowance()) > 0;
  const u = await getUsage();
  if (!u.ready) return true;
  if (kind === 'order') return u.day < LIMITS.daily && u.month < LIMITS.monthly;
  if (Date.now() < blockedUntil) return false;
  return u.day < LIMITS.daily - LIMITS.reserve && u.month < LIMITS.monthly - LIMITS.reserve;
}
async function logSend(kind, ok, status) {
  if (status === 429) blockedUntil = Date.now() + H;
  const a = db();
  if (logMissing || !a) return;
  const { error } = await a.from('email_log').insert({ kind, ok, status: status ?? null });
  if (error && /email_log|does not exist|schema cache/.test(error.message || '')) logMissing = true;
}
setEmailHook({ canSend, log: logSend });
