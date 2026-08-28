import { db } from '@/db/database';
import { round2 } from '@/lib/money';
import type { Customer, Item, Payment } from '@/domain/types';

export interface DateRange { start: string; end: string; }

export interface RevenueSummary {
  received: number; // payments in (settlements + advances - refunds)
  rentalRealized: number; // rental charges realized from returns in range
  damageRecovered: number;
  depositsHeld: number;
  outstandingReceivable: number;
}

export interface ItemPerformance {
  item_id: string;
  sku: string;
  name_en: string;
  name_si: string;
  category_id: string | null;
  rentals: number;
  realizedRevenue: number;
  damageCost: number;
  currentRented: number;
  available: number;
  total: number;
  utilization: number; // rented / total
}

export interface Receivable {
  rental_id: string;
  rental_no: string;
  customer_id: string;
  customer: string;
  phone: string;
  total: number;
  paid: number;
  outstanding: number;
  expected_return_at: string;
  daysOverdue: number;
  depositHeld: number;
}

export interface CustomerScore {
  customer_id: string;
  name: string;
  phone: string;
  rentals: number;
  onTimeReturns: number;
  lateReturns: number;
  outstanding: number;
  damageIncidents: number;
  lostItems: number;
  lifetimeRevenue: number;
  score: number; // 0-100, transparent
  band: 'LOW' | 'MEDIUM' | 'HIGH'; // risk
}

const inRange = (iso: string, r: DateRange) => iso >= r.start && iso <= r.end;

function paymentIn(p: Payment) {
  return p.kind === 'REFUND' ? -p.amount : p.amount;
}

export interface TrendPoint { date: string; received: number; realized: number; damage: number; }

// Daily (or monthly for long spans) revenue trend for the range (§29/§42).
export async function revenueTimeseries(range: DateRange): Promise<TrendPoint[]> {
  const payments = await db.payments.toArray();
  const returnItems = await db.return_items.toArray();

  // Choose bucket granularity: day if span <= 62 days, else month.
  const spanDays = range.start === '0000' ? 9999 : Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000);
  const byMonth = spanDays > 62;
  const keyOf = (iso: string) => (byMonth ? iso.slice(0, 7) : iso.slice(0, 10));

  const map = new Map<string, TrendPoint>();
  const bump = (iso: string, field: 'received' | 'realized' | 'damage', amt: number) => {
    if (!inRange(iso, range)) return;
    const k = keyOf(iso);
    const cur = map.get(k) ?? { date: k, received: 0, realized: 0, damage: 0 };
    cur[field] = round2(cur[field] + amt);
    map.set(k, cur);
  };
  payments.forEach((p) => bump(p.created_at, 'received', paymentIn(p)));
  returnItems.forEach((r) => { bump(r.returned_at, 'realized', r.line_charge); bump(r.returned_at, 'damage', r.damage_charge); });

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export interface CategoryEarning { category_id: string | null; name_en: string; name_si: string; revenue: number; rentals: number; }

// Revenue grouped by equipment category (§30).
export async function categoryEarnings(range?: DateRange): Promise<CategoryEarning[]> {
  const categories = await db.categories.toArray();
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const items = await db.items.toArray();
  const itemCat = Object.fromEntries(items.map((i) => [i.id, i.category_id]));
  const returnItems = await db.return_items.toArray();

  const agg = new Map<string, CategoryEarning>();
  for (const r of returnItems) {
    if (range && !inRange(r.returned_at, range)) continue;
    const catId = itemCat[r.item_id] ?? 'none';
    const cat = catId !== 'none' ? catMap[catId] : undefined;
    const cur = agg.get(catId) ?? {
      category_id: catId === 'none' ? null : catId,
      name_en: cat?.category_name_en ?? 'Uncategorized',
      name_si: cat?.category_name_si ?? '',
      revenue: 0, rentals: 0,
    };
    cur.revenue = round2(cur.revenue + r.line_charge);
    cur.rentals += r.quantity;
    agg.set(catId, cur);
  }
  return Array.from(agg.values()).sort((a, b) => b.revenue - a.revenue);
}

export async function revenueSummary(range: DateRange): Promise<RevenueSummary> {
  const payments = await db.payments.toArray();
  const received = round2(payments.filter((p) => inRange(p.created_at, range)).reduce((s, p) => s + paymentIn(p), 0));

  const returnItems = await db.return_items.toArray();
  const rentalRealized = round2(returnItems.filter((r) => inRange(r.returned_at, range)).reduce((s, r) => s + r.line_charge, 0));
  const damageRecovered = round2(returnItems.filter((r) => inRange(r.returned_at, range)).reduce((s, r) => s + r.damage_charge, 0));

  const deposits = await db.security_deposits.toArray();
  const depositsHeld = round2(
    deposits.filter((d) => d.status === 'HELD' || d.status === 'PARTIALLY_REFUNDED').reduce((s, d) => s + d.amount_held, 0),
  );

  const receivables = await accountsReceivable();
  const outstandingReceivable = round2(receivables.reduce((s, r) => s + r.outstanding, 0));

  return { received, rentalRealized, damageRecovered, depositsHeld, outstandingReceivable };
}

export async function accountsReceivable(): Promise<Receivable[]> {
  const rentals = await db.rentals.filter((r) => r.status !== 'CANCELLED').toArray();
  const payments = await db.payments.toArray();
  const deposits = await db.security_deposits.toArray();
  const customers = await db.customers.toArray();
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c])) as Record<string, Customer>;
  const nowIso = new Date().toISOString();

  const out: Receivable[] = [];
  for (const r of rentals) {
    const paid = payments.filter((p) => p.rental_id === r.id).reduce((s, p) => s + paymentIn(p), 0);
    const outstanding = round2(r.total - paid);
    if (outstanding <= 0.01) continue;
    const depositHeld = deposits.filter((d) => d.rental_id === r.id && (d.status === 'HELD' || d.status === 'PARTIALLY_REFUNDED')).reduce((s, d) => s + d.amount_held, 0);
    const c = cmap[r.customer_id];
    const daysOverdue = r.expected_return_at < nowIso ? Math.floor((Date.parse(nowIso) - Date.parse(r.expected_return_at)) / 86400000) : 0;
    out.push({
      rental_id: r.id, rental_no: r.rental_no, customer_id: r.customer_id,
      customer: c ? c.company_name || c.full_name : '—', phone: c?.primary_phone ?? '',
      total: r.total, paid: round2(paid), outstanding, expected_return_at: r.expected_return_at,
      daysOverdue, depositHeld: round2(depositHeld),
    });
  }
  return out.sort((a, b) => b.outstanding - a.outstanding);
}

export async function itemPerformance(range?: DateRange): Promise<ItemPerformance[]> {
  const items = await db.items.toArray();
  const stocks = await db.inventory_stock.toArray();
  const smap = Object.fromEntries(stocks.map((s) => [s.item_id, s]));
  const rentalItems = await db.rental_items.toArray();
  const returnItems = await db.return_items.toArray();
  const damages = await db.damage_reports.toArray();

  return items
    .map((it: Item) => {
      const rentalLines = rentalItems.filter((r) => r.item_id === it.id);
      const rentals = new Set(rentalLines.map((r) => r.rental_id)).size;
      const rets = returnItems.filter((r) => r.item_id === it.id && (!range || inRange(r.returned_at, range)));
      const realizedRevenue = round2(rets.reduce((s, r) => s + r.line_charge, 0));
      const damageCost = round2(damages.filter((dr) => dr.item_id === it.id).reduce((s, dr) => s + (dr.final_charge || dr.estimated_charge || 0), 0));
      const st = smap[it.id];
      const total = st?.total ?? 0;
      return {
        item_id: it.id, sku: it.sku, name_en: it.name_en, name_si: it.name_si, category_id: it.category_id,
        rentals, realizedRevenue, damageCost,
        currentRented: st?.rented ?? 0, available: st?.available ?? 0, total,
        utilization: total > 0 ? round2(((st?.rented ?? 0) / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.realizedRevenue - a.realizedRevenue);
}

// Transparent customer reliability/risk score (§35/§68).
export async function customerScores(): Promise<CustomerScore[]> {
  const customers = await db.customers.toArray();
  const rentals = await db.rentals.toArray();
  const returns = await db.returns.toArray();
  const returnItems = await db.return_items.toArray();
  const payments = await db.payments.toArray();

  return customers
    .map((c) => {
      const crs = rentals.filter((r) => r.customer_id === c.id);
      const rentalIds = new Set(crs.map((r) => r.id));
      let onTime = 0, late = 0;
      for (const r of crs) {
        const rets = returns.filter((rr) => rr.rental_id === r.id);
        if (rets.length === 0) continue;
        const lastReturn = rets.map((rr) => rr.actual_return_at).sort().slice(-1)[0];
        if (r.status === 'RETURNED' || r.status === 'CLOSED') {
          if (lastReturn && lastReturn <= r.expected_return_at) onTime++; else late++;
        }
      }
      const outstanding = round2(
        crs.reduce((s, r) => {
          const paid = payments.filter((p) => p.rental_id === r.id).reduce((x, p) => x + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
          return s + Math.max(0, r.total - paid);
        }, 0),
      );
      const belongsToCustomer = (returnId: string) => {
        const ret = returns.find((rr) => rr.id === returnId);
        return !!ret && rentalIds.has(ret.rental_id);
      };
      const dmg = returnItems.filter(
        (ri) => (ri.condition === 'MINOR_DAMAGE' || ri.condition === 'MAJOR_DAMAGE') && belongsToCustomer(ri.return_id),
      ).length;
      const lostItems = returnItems.filter(
        (ri) => (ri.condition === 'LOST' || ri.condition === 'MISSING') && belongsToCustomer(ri.return_id),
      ).length;
      const lifetimeRevenue = round2(
        payments.filter((p) => p.customer_id === c.id).reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0),
      );

      // Transparent weighting.
      let score = 60;
      score += onTime * 8;
      score += Math.min(20, crs.length * 2);
      score -= late * 12;
      score -= outstanding > 0 ? 15 : 0;
      score -= dmg * 8;
      score -= lostItems * 20;
      score = Math.max(0, Math.min(100, score));
      const band: CustomerScore['band'] = score >= 70 ? 'LOW' : score >= 45 ? 'MEDIUM' : 'HIGH';

      return {
        customer_id: c.id, name: c.company_name || c.full_name, phone: c.primary_phone,
        rentals: crs.length, onTimeReturns: onTime, lateReturns: late, outstanding,
        damageIncidents: dmg, lostItems, lifetimeRevenue, score, band,
      };
    })
    .filter((c) => c.rentals > 0)
    .sort((a, b) => b.lifetimeRevenue - a.lifetimeRevenue);
}
