// growth/ledger.js – uproszczona ewidencja sprzedaży (działalność nierejestrowana), jak w Aktach.
// Każda opłacona płatność i każdy zwrot zapisuje się SAM w tabeli sales_ledger (checkout.js),
// z datą dnia w czasie polskim. Zwrot to osobny wpis z kwotą ujemną w dniu zwrotu.
import { db, warsawDate, quarterStart, getAdmins, isAdminOrder, zl } from './core.js';

export async function recordLedger({ order, kind, amountGrosze, at = new Date() }) {
  const a = db();
  if (!a || !order?.id) return;
  const admins = await getAdmins().catch(() => null);
  if (admins && isAdminOrder(order, admins)) return; // zamówienia testowe z kont adminów
  const amount = kind === 'refund' ? -Math.abs(amountGrosze) : Math.abs(amountGrosze);
  if (!amount) return;
  const { error } = await a.from('sales_ledger').upsert({
    order_id: order.id, order_number: order.number ?? null, kind, amount_grosze: amount,
    occurred_at: at.toISOString(), entry_date: warsawDate(at),
  }, { onConflict: 'order_id,kind', ignoreDuplicates: true });
  if (error) console.error('[ewidencja]', error.message);
}

const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
export const monthLabel = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const isMonth = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const currentMonth = () => warsawDate().slice(0, 7);

export async function getLedgerMonth(month) {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const { data, error } = await db().from('sales_ledger').select('order_number, kind, amount_grosze, entry_date').gte('entry_date', `${month}-01`).lt('entry_date', next).order('entry_date').order('id');
  if (error) throw new Error(error.message);
  const days = new Map();
  for (const r of data || []) {
    const d = days.get(r.entry_date) ?? { date: r.entry_date, salesGrosze: 0, refundsGrosze: 0, orders: [] };
    if (r.kind === 'refund') { d.refundsGrosze += r.amount_grosze; d.orders.push(`zwrot ${r.order_number}`); }
    else { d.salesGrosze += r.amount_grosze; d.orders.push(String(r.order_number)); }
    days.set(r.entry_date, d);
  }
  let cum = 0, lp = 0;
  const list = [...days.values()].map((d) => { const net = d.salesGrosze + d.refundsGrosze; cum += net; return { lp: ++lp, ...d, netGrosze: net, cumulativeGrosze: cum }; });
  return { month, days: list, salesGrosze: list.reduce((s, d) => s + d.salesGrosze, 0), refundsGrosze: list.reduce((s, d) => s + d.refundsGrosze, 0), netGrosze: cum };
}

export async function listLedgerMonths() {
  const { data } = await db().from('sales_ledger').select('entry_date').order('entry_date', { ascending: false }).limit(5000);
  const set = new Set((data || []).map((r) => String(r.entry_date).slice(0, 7)));
  set.add(currentMonth());
  return [...set].sort().reverse();
}

/** Przychód (sprzedaż minus zwroty) od początku bieżącego kwartału. */
export async function getQuarterNet() {
  const { data, error } = await db().from('sales_ledger').select('amount_grosze').gte('entry_date', quarterStart()).limit(50000);
  if (error) return { ready: false, net: 0 };
  return { ready: true, net: (data || []).reduce((s, r) => s + r.amount_grosze, 0) };
}

/** Plik CSV do Excela (średniki, polskie znaki z BOM). */
export function ledgerCsv(l) {
  const day = (iso) => iso.split('-').reverse().join('.');
  const money = (g) => (g / 100).toFixed(2).replace('.', ',');
  const rows = [['Lp.', 'Data', 'Sprzedaż (zł)', 'Zwroty (zł)', 'Przychód dnia (zł)', 'Narastająco w miesiącu (zł)', 'Zamówienia']];
  for (const d of l.days) rows.push([d.lp, day(d.date), money(d.salesGrosze), money(d.refundsGrosze), money(d.netGrosze), money(d.cumulativeGrosze), d.orders.join(', ')]);
  rows.push(['', `Razem ${monthLabel(l.month)}`, money(l.salesGrosze), money(l.refundsGrosze), money(l.netGrosze), '', '']);
  rows.push([]);
  rows.push(['', 'Ewidencja sprzedaży – działalność nierejestrowana (art. 5 ustawy Prawo przedsiębiorców). Sprzedawca: Aleksander Fernandes, PatternTo.']);
  rows.push(['', `Wygenerowano ${new Date().toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}. Kwoty = ceny zapłacone przez klientów (przed prowizją Stripe).`]);
  const cell = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
export { zl };
