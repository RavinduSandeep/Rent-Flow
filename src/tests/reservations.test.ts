import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { seedIfEmpty } from '@/db/seed';
import {
  createReservation, recordReservationAdvance, changeReservationDate, convertToRental,
} from '@/services/reservationService';
import type { ReservationLineInput } from '@/services/reservationService';

async function reset() { await db.delete(); await db.open(); await seedIfEmpty(); }
async function itemBySku(sku: string) { return (await db.items.where('sku').equals(sku).first())!; }

function resLine(item: { id: string; name_en: string; name_si: string; daily_rate: number }, qty: number): ReservationLineInput {
  return { item_id: item.id, name_en: item.name_en, name_si: item.name_si, asset_id: null, quantity: qty, rate_type: 'DAILY', unit_rate: item.daily_rate, duration_units: 2, deposit_each: 0, notes: '' };
}

describe('reservations with advance lock (§8–§11, §72)', () => {
  beforeEach(reset);

  it('locks after advance, blocks unauthorized date change, converts to a rental', async () => {
    const gen = await itemBySku('GEN-001');
    const customer = (await db.customers.toArray())[0];

    const res = await createReservation({
      customer_id: customer.id,
      expected_start_at: new Date('2026-09-05T09:00:00').toISOString(),
      expected_return_at: new Date('2026-09-07T17:00:00').toISOString(),
      reminder_at: new Date('2026-09-07T09:00:00').toISOString(),
      lines: [resLine(gen, 1)], // 4500 * 2 = 9000 estimated
      deposit_estimate: 25000,
      notes: '',
      user_id: null,
    });
    // 20% advance required
    expect(res.status).toBe('AWAITING_ADVANCE');
    expect(res.required_advance).toBe(1800);
    expect(res.locked).toBe(false);

    await recordReservationAdvance(res.id, 5000, null);
    let updated = await db.reservations.get(res.id);
    expect(updated?.locked).toBe(true);
    expect(updated?.status).toBe('CONFIRMED'); // 5000 >= 1800

    // Unauthorized date change on a locked reservation is rejected
    await expect(
      changeReservationDate({ reservationId: res.id, newStart: new Date('2026-09-10T09:00:00').toISOString(), newReturn: new Date('2026-09-12T17:00:00').toISOString(), reason: 'customer request', authorized: false, userId: null }),
    ).rejects.toThrow(/locked/i);

    // Authorized manager can change it (history preserved)
    await changeReservationDate({ reservationId: res.id, newStart: new Date('2026-09-10T09:00:00').toISOString(), newReturn: new Date('2026-09-12T17:00:00').toISOString(), reason: 'customer request', authorized: true, userId: null });
    updated = await db.reservations.get(res.id);
    expect(updated?.expected_start_at).toBe(new Date('2026-09-10T09:00:00').toISOString());
    expect((await db.reservation_changes.where('reservation_id').equals(res.id).toArray()).some((c) => c.type === 'DATE_CHANGED')).toBe(true);

    // Convert to rental — advance carried over as a payment
    const rentalId = await convertToRental(res.id, null);
    const rental = await db.rentals.get(rentalId);
    expect(rental).toBeTruthy();
    const payments = await db.payments.where('rental_id').equals(rentalId).toArray();
    expect(payments.some((p) => p.kind === 'ADVANCE' && p.amount === 5000)).toBe(true);
    const finalRes = await db.reservations.get(res.id);
    expect(finalRes?.status).toBe('CONVERTED_TO_RENTAL');
    expect(finalRes?.converted_rental_id).toBe(rentalId);
  });
});
