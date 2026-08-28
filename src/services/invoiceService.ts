import { db } from '@/db/database';
import { round2 } from '@/lib/money';
import { billablePeriods, lineCharge } from './billingService';
import { now } from '@/lib/ids';
import type { BusinessSettings } from '@/domain/types';

export interface FinalInvoiceLine {
  rental_item_id: string;
  name_en: string;
  name_si: string;
  rate_type: string;
  unit_rate: number;
  quantity: number;
  returned_quantity: number;
  outstanding_quantity: number;
  days_charged: number; // representative (weighted) day count for display
  rental_charge: number;
  damage_charge: number;
  lost_quantity: number;
  lost_charge: number;
}

export interface FinalInvoiceBreakdown {
  lines: FinalInvoiceLine[];
  subtotal: number;
  discount: number;
  additional_charges: number;
  tax: number;
  total: number;
  advance_paid: number;
  other_payments: number;
  deposit_held: number;
  amount_due: number;
  finalize_at: string;
}

// Computes the FINAL invoice from ACTUAL return dates per line (§15/§19).
// Returned portions are billed from the line's start to their own actual return date;
// any still-outstanding quantity is billed up to `finalizeAt`.
export async function computeFinalInvoice(rentalId: string, finalizeAt = now()): Promise<FinalInvoiceBreakdown> {
  const rental = await db.rentals.get(rentalId);
  if (!rental) throw new Error('Rental not found');
  const settings = (await db.settings.get('settings')) as BusinessSettings;
  const mode = settings?.rental_day_mode ?? 'CALENDAR_DAY';
  const items = await db.rental_items.where('rental_id').equals(rentalId).toArray();
  const returnItems = await db.return_items.toArray();

  const lines: FinalInvoiceLine[] = [];
  for (const ri of items) {
    // Fall back to the rental start for data created before per-line timestamps existed.
    const lineStart = ri.line_started_at || rental.start_at;
    const rets = returnItems.filter((r) => r.rental_item_id === ri.id);
    let rentalChargeSum = 0;
    let daysWeighted = 0;
    let returnedQty = 0;
    let damageSum = 0;
    let lostSum = 0;
    let lostQty = 0;

    for (const r of rets) {
      const periods = billablePeriods(lineStart, r.returned_at || r.created_at, ri.rate_type, mode);
      const charge = lineCharge(ri.unit_rate, periods, r.quantity);
      rentalChargeSum += charge;
      daysWeighted += periods * r.quantity;
      returnedQty += r.quantity;
      // separate damage vs loss so the invoice can show them distinctly
      if (r.condition === 'LOST' || r.condition === 'MISSING') { lostSum += r.damage_charge || 0; lostQty += r.quantity; }
      else if (r.condition === 'MINOR_DAMAGE' || r.condition === 'MAJOR_DAMAGE') { damageSum += r.damage_charge || 0; }
    }

    const outstanding = ri.quantity - returnedQty;
    if (outstanding > 0) {
      const periods = billablePeriods(lineStart, finalizeAt, ri.rate_type, mode);
      rentalChargeSum += lineCharge(ri.unit_rate, periods, outstanding);
      daysWeighted += periods * outstanding;
    }

    lines.push({
      rental_item_id: ri.id,
      name_en: ri.name_en,
      name_si: ri.name_si,
      rate_type: ri.rate_type,
      unit_rate: ri.unit_rate,
      quantity: ri.quantity,
      returned_quantity: returnedQty,
      outstanding_quantity: outstanding,
      days_charged: ri.quantity > 0 ? round2(daysWeighted / ri.quantity) : 0,
      rental_charge: round2(rentalChargeSum),
      damage_charge: round2(damageSum),
      lost_quantity: lostQty,
      lost_charge: round2(lostSum),
    });
  }

  const rentalRevenue = round2(lines.reduce((s, l) => s + l.rental_charge, 0));
  const damageTotal = round2(lines.reduce((s, l) => s + l.damage_charge + l.lost_charge, 0));
  const discount = rental.discount || 0;
  const additional = rental.additional_charges || 0;
  const taxableBase = Math.max(0, rentalRevenue + damageTotal - discount + additional);
  const tax = round2((taxableBase * (settings?.tax_percent ?? 0)) / 100);
  const total = round2(taxableBase + tax);

  const payments = await db.payments.where('rental_id').equals(rentalId).toArray();
  const advance = round2(payments.filter((p) => p.kind === 'ADVANCE').reduce((s, p) => s + p.amount, 0));
  const other = round2(
    payments.filter((p) => p.kind !== 'ADVANCE').reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0),
  );
  const deposits = await db.security_deposits.where('rental_id').equals(rentalId).toArray();
  const depositHeld = round2(
    deposits.filter((d) => d.status === 'HELD' || d.status === 'PARTIALLY_REFUNDED').reduce((s, d) => s + d.amount_held, 0),
  );

  return {
    lines,
    subtotal: rentalRevenue,
    discount,
    additional_charges: additional + damageTotal,
    tax,
    total,
    advance_paid: advance,
    other_payments: other,
    deposit_held: depositHeld,
    amount_due: round2(total - advance - other),
    finalize_at: finalizeAt,
  };
}
