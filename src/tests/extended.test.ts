import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { seedIfEmpty } from '@/db/seed';
import { checkout, addItemsToRental, findSameDayActiveRental } from '@/services/rentalService';
import { processReturn } from '@/services/returnService';
import { computeFinalInvoice } from '@/services/invoiceService';
import { availableQuantity } from '@/services/inventoryService';
import type { CheckoutLineInput } from '@/services/rentalService';

async function reset() {
  await db.delete();
  await db.open();
  await seedIfEmpty();
}
async function itemBySku(sku: string) {
  return (await db.items.where('sku').equals(sku).first())!;
}
function line(over: Partial<CheckoutLineInput> & { item_id: string; name_en: string; name_si: string }): CheckoutLineInput {
  return { asset_id: null, quantity: 1, rate_type: 'DAILY', unit_rate: 100, duration_units: 2, discount: 0, deposit_each: 0, condition_out: 'GOOD', accessories: '', notes: '', ...over };
}

describe('same-day rental merge (§1–§5, §71)', () => {
  beforeEach(reset);

  it('adds later items to the same rental instead of creating a new one', async () => {
    const mixer = await itemBySku('MIX-001');
    const gen = await itemBySku('GEN-001');
    const customer = (await db.customers.toArray())[0];

    const rental = await checkout({
      customer_id: customer.id,
      start_at: new Date().toISOString(),
      expected_return_at: new Date(Date.now() + 86400000).toISOString(),
      reminder_at: new Date(Date.now() + 86400000).toISOString(),
      lines: [line({ item_id: mixer.id, name_en: mixer.name_en, name_si: mixer.name_si })],
      advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
    });

    const same = await findSameDayActiveRental(customer.id);
    expect(same?.id).toBe(rental.id);

    const genAsset = await db.inventory_assets.where({ item_id: gen.id, status: 'AVAILABLE' }).first();
    const availBefore = await availableQuantity(gen.id);
    await addItemsToRental(
      rental.id,
      [line({ item_id: gen.id, name_en: gen.name_en, name_si: gen.name_si, asset_id: genAsset!.id, unit_rate: gen.daily_rate })],
      null,
    );

    // Still one rental, now with two lines; generator availability decreased.
    expect((await db.rentals.where('customer_id').equals(customer.id).toArray()).length).toBe(1);
    expect((await db.rental_items.where('rental_id').equals(rental.id).toArray()).length).toBe(2);
    expect(await availableQuantity(gen.id)).toBe(availBefore - 1);
  });
});

describe('final invoice uses actual return date (§14/§15/§17)', () => {
  beforeEach(reset);

  it('bills calendar days from start to actual return', async () => {
    const mold = await itemBySku('MLD-001');
    const customer = (await db.customers.toArray())[0];
    const start = new Date('2026-08-28T10:00:00').toISOString();

    const rental = await checkout({
      customer_id: customer.id,
      start_at: start,
      expected_return_at: new Date('2026-08-30T17:00:00').toISOString(),
      reminder_at: new Date('2026-08-30T09:00:00').toISOString(),
      lines: [line({ item_id: mold.id, name_en: mold.name_en, name_si: mold.name_si, quantity: 10, unit_rate: 150 })],
      advance_amount: 5000, advance_method: 'CASH', deposit_amount: 5000, discount: 0, additional_charges: 0, notes: '', user_id: null,
    });

    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    // Returned on 30 Aug → 3 calendar days
    await processReturn({
      rental_id: rental.id,
      lines: [{ rental_item_id: rLine.id, quantity: 10, condition: 'GOOD', damage_note: '', photo_attachment_ids: [] }],
      notes: '', user_id: null,
      actual_return_at: new Date('2026-08-30T14:00:00').toISOString(),
    });

    const inv = await computeFinalInvoice(rental.id);
    // 150 * 3 days * 10 molds = 4500
    expect(inv.subtotal).toBe(4500);
    expect(inv.advance_paid).toBe(5000);
    expect(inv.amount_due).toBe(4500 - 5000); // overpaid by advance (negative = credit)
    expect(inv.deposit_held).toBe(5000);
  });

  it('adds a lost-item replacement charge to the final invoice (user request)', async () => {
    const grinder = await itemBySku('GRN-001'); // total 8
    const customer = (await db.customers.toArray())[0];
    const rental = await checkout({
      customer_id: customer.id,
      start_at: new Date('2026-08-28T10:00:00').toISOString(),
      expected_return_at: new Date('2026-08-29T17:00:00').toISOString(),
      reminder_at: new Date('2026-08-29T09:00:00').toISOString(),
      lines: [line({ item_id: grinder.id, name_en: grinder.name_en, name_si: grinder.name_si, quantity: 2, unit_rate: 600 })],
      advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
    });
    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    await processReturn({
      rental_id: rental.id,
      lines: [{ rental_item_id: rLine.id, quantity: 1, condition: 'LOST', damage_note: 'not found on site', damage_charge: 15000, photo_attachment_ids: [] }],
      notes: '', user_id: null,
      actual_return_at: new Date('2026-08-29T14:00:00').toISOString(),
    });
    // stock reflects the loss
    const stock = await db.inventory_stock.get(grinder.id);
    expect(stock?.lost).toBe(1);
    // the loss charge appears on the final invoice, split out as a loss (not damage)
    const inv = await computeFinalInvoice(rental.id);
    const gLine = inv.lines.find((l) => l.rental_item_id === rLine.id)!;
    expect(gLine.lost_quantity).toBe(1);
    expect(gLine.lost_charge).toBe(15000);
    expect(gLine.damage_charge).toBe(0);
    expect(inv.additional_charges).toBeGreaterThanOrEqual(15000);
  });

  it('does not crash returning a legacy rental line missing line_started_at', async () => {
    const mold = await itemBySku('MLD-001');
    const customer = (await db.customers.toArray())[0];
    const rental = await checkout({
      customer_id: customer.id,
      start_at: new Date('2026-08-28T10:00:00').toISOString(),
      expected_return_at: new Date('2026-08-30T17:00:00').toISOString(),
      reminder_at: new Date('2026-08-30T09:00:00').toISOString(),
      lines: [line({ item_id: mold.id, name_en: mold.name_en, name_si: mold.name_si, quantity: 4, unit_rate: 150 })],
      advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
    });
    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    // Simulate an old row created before per-line timestamps existed.
    await db.rental_items.update(rLine.id, { line_started_at: undefined as unknown as string });

    await expect(
      processReturn({
        rental_id: rental.id,
        lines: [{ rental_item_id: rLine.id, quantity: 4, condition: 'GOOD', damage_note: '', photo_attachment_ids: [] }],
        notes: '', user_id: null,
        actual_return_at: new Date('2026-08-30T14:00:00').toISOString(),
      }),
    ).resolves.toBeTruthy();

    // Falls back to rental start → 28→30 Aug = 3 days × 150 × 4 = 1800
    const inv = await computeFinalInvoice(rental.id);
    expect(inv.subtotal).toBe(1800);
  });
});
