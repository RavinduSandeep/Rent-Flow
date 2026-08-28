import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { seedIfEmpty } from '@/db/seed';
import { checkout, updateRentalLine, removeRentalLine, updateRentalMeta } from '@/services/rentalService';
import { availableQuantity } from '@/services/inventoryService';
import type { CheckoutLineInput } from '@/services/rentalService';

async function reset() { await db.delete(); await db.open(); await seedIfEmpty(); }
async function itemBySku(sku: string) { return (await db.items.where('sku').equals(sku).first())!; }
function line(o: Partial<CheckoutLineInput> & { item_id: string; name_en: string; name_si: string }): CheckoutLineInput {
  return { asset_id: null, quantity: 1, rate_type: 'DAILY', unit_rate: 150, duration_units: 2, discount: 0, deposit_each: 0, condition_out: 'GOOD', accessories: '', notes: '', ...o };
}
async function makeRental(qty = 10) {
  const mold = await itemBySku('MLD-001');
  const customer = (await db.customers.toArray())[0];
  const rental = await checkout({
    customer_id: customer.id,
    start_at: new Date('2026-08-28T10:00:00').toISOString(),
    expected_return_at: new Date('2026-08-30T17:00:00').toISOString(),
    reminder_at: new Date('2026-08-30T09:00:00').toISOString(),
    lines: [line({ item_id: mold.id, name_en: mold.name_en, name_si: mold.name_si, quantity: qty, unit_rate: 150 })],
    advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
  });
  return { rental, mold };
}

describe('editing an open rental (§4)', () => {
  beforeEach(reset);

  it('reduces a line quantity and returns stock to available', async () => {
    const { rental, mold } = await makeRental(10);
    expect(await availableQuantity(mold.id)).toBe(90); // 100 - 10
    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    await updateRentalLine(rLine.id, { quantity: 6, unit_rate: 200 }, null);
    expect(await availableQuantity(mold.id)).toBe(94); // 4 returned to stock
    const updated = await db.rental_items.get(rLine.id);
    expect(updated?.quantity).toBe(6);
    expect(updated?.line_total).toBe(200 * 2 * 6); // rate × units × qty
  });

  it('removes an un-returned line and reverses all its inventory', async () => {
    const { rental, mold } = await makeRental(5);
    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    await removeRentalLine(rLine.id, null);
    expect(await availableQuantity(mold.id)).toBe(100);
    expect((await db.rental_items.where('rental_id').equals(rental.id).toArray()).length).toBe(0);
  });

  it('updates the expected return + reminder and keeps the reminder row aligned', async () => {
    const { rental } = await makeRental(3);
    const newReturn = new Date('2026-09-03T17:00:00').toISOString();
    await updateRentalMeta(rental.id, { expected_return_at: newReturn }, true, null);
    const updated = await db.rentals.get(rental.id);
    expect(updated?.expected_return_at).toBe(newReturn);
    expect(updated?.reminder_at).toBe(newReturn); // synced
    const reminder = await db.rental_reminders.where('rental_id').equals(rental.id).first();
    expect(reminder?.reminder_at).toBe(newReturn);
  });

  it('refuses to edit a closed rental', async () => {
    const { rental } = await makeRental(2);
    await db.rentals.update(rental.id, { status: 'CLOSED' });
    await expect(updateRentalMeta(rental.id, { notes: 'x' }, false, null)).rejects.toThrow(/closed/i);
  });
});
