import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { round2 } from '@/lib/money';
import { nextNumber } from './numberingService';
import { audit } from './auditService';
import { checkout, findSameDayActiveRental, addItemsToRental, type CheckoutLineInput } from './rentalService';
import type {
  Reservation, ReservationItem, ReservationChange, ReservationChangeType, BusinessSettings, RateType,
} from '@/domain/types';

export interface ReservationLineInput {
  item_id: string;
  name_en: string;
  name_si: string;
  asset_id: string | null;
  quantity: number;
  rate_type: RateType;
  unit_rate: number;
  duration_units: number;
  deposit_each: number;
  notes: string;
}

export function requiredAdvanceFor(estimatedValue: number, settings: BusinessSettings): number {
  if (!settings.reservation_require_advance) return 0;
  if (settings.reservation_advance_type === 'PERCENT') {
    return round2((estimatedValue * settings.reservation_advance_value) / 100);
  }
  return round2(settings.reservation_advance_value);
}

async function recordChange(reservationId: string, type: ReservationChangeType, oldV: unknown, newV: unknown, reason: string, userId: string | null) {
  const change: ReservationChange = {
    id: uuid(), reservation_id: reservationId, type, old_values: oldV, new_values: newV, reason, user_id: userId, created_at: now(),
  };
  await db.reservation_changes.add(change);
}

export async function createReservation(input: {
  customer_id: string;
  expected_start_at: string;
  expected_return_at: string;
  reminder_at: string;
  lines: ReservationLineInput[];
  deposit_estimate: number;
  notes: string;
  user_id: string | null;
}): Promise<Reservation> {
  const settings = (await db.settings.get('settings')) as BusinessSettings;
  const estimated = round2(input.lines.reduce((s, l) => s + l.unit_rate * l.duration_units * l.quantity, 0));
  const required = requiredAdvanceFor(estimated, settings);
  const id = uuid();
  const reservation_no = await nextNumber('RES');
  const ts = now();

  const reservation: Reservation = {
    id,
    reservation_no,
    customer_id: input.customer_id,
    status: required > 0 ? 'AWAITING_ADVANCE' : 'CONFIRMED',
    created_at: ts,
    expected_start_at: input.expected_start_at,
    expected_return_at: input.expected_return_at,
    reminder_at: input.reminder_at,
    estimated_value: estimated,
    required_advance: required,
    advance_paid: 0,
    deposit_estimate: round2(input.deposit_estimate || 0),
    locked: false,
    converted_rental_id: null,
    notes: input.notes,
    created_by: input.user_id,
    updated_by: input.user_id,
    updated_at: ts,
    search_blob: reservation_no.toLowerCase(),
  };
  await db.reservations.add(reservation);
  for (const l of input.lines) {
    const ri: ReservationItem = {
      id: uuid(), reservation_id: id, item_id: l.item_id, name_en: l.name_en, name_si: l.name_si,
      asset_id: l.asset_id, quantity: l.quantity, rate_type: l.rate_type, unit_rate: l.unit_rate,
      duration_units: l.duration_units, deposit_each: l.deposit_each,
      line_total: round2(l.unit_rate * l.duration_units * l.quantity), notes: l.notes,
    };
    await db.reservation_items.add(ri);
  }
  await recordChange(id, 'CREATED', null, { reservation_no, estimated, required }, '', input.user_id);
  await audit({ userId: input.user_id, action: 'RESERVATION_CREATED', entity: 'reservations', recordId: id, newValues: { reservation_no } });
  return reservation;
}

// Record a reservation advance. Once advance > 0 the reservation is financially locked (§9).
export async function recordReservationAdvance(reservationId: string, amount: number, userId: string | null): Promise<void> {
  const r = await db.reservations.get(reservationId);
  if (!r) throw new Error('Reservation not found');
  if (amount <= 0) throw new Error('Advance must be positive');
  const advance_paid = round2(r.advance_paid + amount);
  const status = advance_paid >= r.required_advance ? 'CONFIRMED' : 'AWAITING_ADVANCE';
  await db.reservations.update(reservationId, { advance_paid, locked: true, status, updated_by: userId, updated_at: now() });
  await recordChange(reservationId, 'ADVANCE_RECORDED', { advance_paid: r.advance_paid }, { advance_paid }, '', userId);
  await audit({ userId, action: 'RESERVATION_ADVANCE', entity: 'reservations', recordId: reservationId, newValues: { amount } });
}

// Controlled date change (§10). Locked reservations require an authorized user + reason.
export async function changeReservationDate(params: {
  reservationId: string;
  newStart: string;
  newReturn: string;
  reason: string;
  authorized: boolean;
  userId: string | null;
}): Promise<void> {
  const r = await db.reservations.get(params.reservationId);
  if (!r) throw new Error('Reservation not found');
  if (r.locked && !params.authorized) {
    throw new Error('This reservation is financially locked. Manager authorization is required to change dates.');
  }
  if (!params.reason.trim()) throw new Error('A reason is required to change a reservation date');
  await db.reservations.update(params.reservationId, {
    expected_start_at: params.newStart, expected_return_at: params.newReturn, updated_by: params.userId, updated_at: now(),
  });
  await recordChange(
    params.reservationId, 'DATE_CHANGED',
    { start: r.expected_start_at, return: r.expected_return_at },
    { start: params.newStart, return: params.newReturn }, params.reason, params.userId,
  );
  await audit({ userId: params.userId, action: 'RESERVATION_DATE_CHANGED', entity: 'reservations', recordId: params.reservationId, reason: params.reason });
}

export async function cancelReservation(reservationId: string, reason: string, userId: string | null): Promise<void> {
  const r = await db.reservations.get(reservationId);
  if (!r) throw new Error('Reservation not found');
  if (r.status === 'CONVERTED_TO_RENTAL') throw new Error('A converted reservation cannot be cancelled');
  await db.reservations.update(reservationId, { status: 'CANCELLED', updated_by: userId, updated_at: now() });
  await recordChange(reservationId, 'CANCELLED', { status: r.status }, { status: 'CANCELLED' }, reason, userId);
  await audit({ userId, action: 'RESERVATION_CANCELLED', entity: 'reservations', recordId: reservationId, reason });
  // Note: advance refund/forfeiture is handled as a separate deliberate action (§9).
}

// Convert a reservation to a rental (§11), reusing all details + advance. Merges into a
// same-day active rental for the customer where one exists (§1).
export async function convertToRental(reservationId: string, userId: string | null): Promise<string> {
  const r = await db.reservations.get(reservationId);
  if (!r) throw new Error('Reservation not found');
  if (r.status === 'CONVERTED_TO_RENTAL') throw new Error('Already converted');
  if (r.status === 'CANCELLED') throw new Error('Cancelled reservation cannot be converted');
  const items = await db.reservation_items.where('reservation_id').equals(reservationId).toArray();
  if (items.length === 0) throw new Error('Reservation has no items');

  const lines: CheckoutLineInput[] = items.map((l) => ({
    item_id: l.item_id, name_en: l.name_en, name_si: l.name_si, asset_id: l.asset_id,
    quantity: l.quantity, rate_type: l.rate_type, unit_rate: l.unit_rate, duration_units: l.duration_units,
    discount: 0, deposit_each: l.deposit_each, condition_out: 'GOOD', accessories: '', notes: l.notes,
  }));

  const existing = await findSameDayActiveRental(r.customer_id);
  let rentalId: string;
  if (existing) {
    await addItemsToRental(existing.id, lines, userId, r.deposit_estimate);
    rentalId = existing.id;
    // carry the reservation advance onto the rental as an advance payment
    if (r.advance_paid > 0) {
      const settings = (await db.settings.get('settings')) as BusinessSettings;
      await db.payments.add({
        id: uuid(), payment_no: await nextNumber(settings?.prefix_payment ?? 'PAY'),
        rental_id: rentalId, customer_id: r.customer_id, kind: 'ADVANCE', amount: r.advance_paid,
        method: 'CASH', reference: `From reservation ${r.reservation_no}`, user_id: userId,
        notes: 'Reservation advance applied', created_at: now(),
      });
    }
  } else {
    const rental = await checkout({
      customer_id: r.customer_id,
      start_at: r.expected_start_at,
      expected_return_at: r.expected_return_at,
      reminder_at: r.reminder_at,
      lines,
      advance_amount: r.advance_paid,
      advance_method: 'CASH',
      deposit_amount: r.deposit_estimate,
      discount: 0,
      additional_charges: 0,
      notes: `Converted from reservation ${r.reservation_no}`,
      user_id: userId,
    });
    rentalId = rental.id;
  }

  await db.reservations.update(reservationId, { status: 'CONVERTED_TO_RENTAL', converted_rental_id: rentalId, updated_by: userId, updated_at: now() });
  await recordChange(reservationId, 'CONVERTED', null, { rentalId }, '', userId);
  await audit({ userId, action: 'RESERVATION_CONVERTED', entity: 'reservations', recordId: reservationId, newValues: { rentalId } });
  return rentalId;
}
