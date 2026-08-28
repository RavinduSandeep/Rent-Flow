import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { seedIfEmpty } from '@/db/seed';
import { searchItems } from '@/repositories/search';
import { checkout, outstandingForRental } from '@/services/rentalService';
import { processReturn } from '@/services/returnService';
import { evaluate } from '@/services/reminderService';
import { availableQuantity } from '@/services/inventoryService';
import type { CheckoutLineInput } from '@/services/rentalService';

async function reset() {
  await db.delete();
  await db.open();
  await seedIfEmpty();
}

async function itemBySku(sku: string) {
  const it = await db.items.where('sku').equals(sku).first();
  if (!it) throw new Error(`missing ${sku}`);
  return it;
}

function line(over: Partial<CheckoutLineInput> & { item_id: string; name_en: string; name_si: string }): CheckoutLineInput {
  return {
    asset_id: null,
    quantity: 1,
    rate_type: 'DAILY',
    unit_rate: 100,
    duration_units: 2,
    discount: 0,
    deposit_each: 0,
    condition_out: 'GOOD',
    accessories: '',
    notes: '',
    ...over,
  };
}

describe('bilingual item search (§15)', () => {
  beforeEach(reset);

  it('finds the concrete mixer by Sinhala, English and alternative name', async () => {
    const bySinhala = await searchItems('කොන්ක්‍රීට්');
    expect(bySinhala.some((i) => i.sku === 'MIX-001')).toBe(true);

    const byEnglish = await searchItems('Concrete');
    expect(byEnglish.some((i) => i.sku === 'MIX-001')).toBe(true);

    const byAlt = await searchItems('Mixer');
    expect(byAlt.some((i) => i.sku === 'MIX-001')).toBe(true);
  });
});

describe('rental → reminder → partial return → resolve (§63)', () => {
  beforeEach(reset);

  it('keeps total owned constant and drives inventory + reminder correctly', async () => {
    const mixer = await itemBySku('MIX-001');
    const mold = await itemBySku('MLD-001');
    const customer = (await db.customers.toArray())[0];

    const moldStockBefore = await db.inventory_stock.get(mold.id);
    expect(moldStockBefore?.total).toBe(100);
    expect(moldStockBefore?.available).toBe(100);

    // Reminder set in the past so evaluate() activates it deterministically.
    const past = new Date(Date.now() - 60_000).toISOString();
    const rental = await checkout({
      customer_id: customer.id,
      start_at: new Date().toISOString(),
      expected_return_at: past,
      reminder_at: past,
      lines: [
        line({ item_id: mixer.id, name_en: mixer.name_en, name_si: mixer.name_si, quantity: 1, unit_rate: mixer.daily_rate }),
        line({ item_id: mold.id, name_en: mold.name_en, name_si: mold.name_si, quantity: 20, unit_rate: mold.daily_rate }),
      ],
      advance_amount: 5000,
      advance_method: 'CASH',
      deposit_amount: 10000,
      discount: 0,
      additional_charges: 0,
      notes: '',
      user_id: null,
    });

    // Inventory changed but total owned constant (§8/§27)
    const moldStock = await db.inventory_stock.get(mold.id);
    expect(moldStock?.total).toBe(100);
    expect(moldStock?.available).toBe(80);
    expect(moldStock?.rented).toBe(20);
    expect(await availableQuantity(mixer.id)).toBe(4);

    // Reminder becomes ACTIVE and rental has 21 outstanding
    await evaluate();
    let reminder = await db.rental_reminders.where('rental_id').equals(rental.id).first();
    expect(reminder?.status).toBe('ACTIVE');
    expect(await outstandingForRental(rental.id)).toBe(21);

    // Advance recorded as payment, deposit held separately (§29/§30)
    expect((await db.payments.where('rental_id').equals(rental.id).toArray()).length).toBe(1);
    expect((await db.security_deposits.where('rental_id').equals(rental.id).toArray())[0].amount_held).toBe(10000);

    // Partial return: 1 mixer + 15 molds
    const items = await db.rental_items.where('rental_id').equals(rental.id).toArray();
    const mixerLine = items.find((i) => i.item_id === mixer.id)!;
    const moldLine = items.find((i) => i.item_id === mold.id)!;
    await processReturn({
      rental_id: rental.id,
      lines: [
        { rental_item_id: mixerLine.id, quantity: 1, condition: 'GOOD', damage_note: '', photo_attachment_ids: [] },
        { rental_item_id: moldLine.id, quantity: 15, condition: 'GOOD', damage_note: '', photo_attachment_ids: [] },
      ],
      notes: '',
      user_id: null,
    });

    // 5 molds outstanding, inventory incremented for returned units
    expect(await outstandingForRental(rental.id)).toBe(5);
    const moldStock2 = await db.inventory_stock.get(mold.id);
    expect(moldStock2?.available).toBe(95); // 80 + 15
    expect(moldStock2?.rented).toBe(5);
    const rentalRow = await db.rentals.get(rental.id);
    expect(rentalRow?.status).toBe('PARTIALLY_RETURNED');

    // Reminder still active while items remain
    reminder = await db.rental_reminders.get(reminder!.id);
    expect(reminder?.status).toBe('ACTIVE');

    // Return remaining 5 molds → outstanding 0 → RETURNED → reminder auto-resolves
    await processReturn({
      rental_id: rental.id,
      lines: [{ rental_item_id: moldLine.id, quantity: 5, condition: 'GOOD', damage_note: '', photo_attachment_ids: [] }],
      notes: '',
      user_id: null,
    });
    expect(await outstandingForRental(rental.id)).toBe(0);
    const finalRental = await db.rentals.get(rental.id);
    expect(finalRental?.status).toBe('RETURNED');
    reminder = await db.rental_reminders.get(reminder!.id);
    expect(reminder?.status).toBe('RESOLVED');

    // Total owned still 100; all molds available again
    const moldFinal = await db.inventory_stock.get(mold.id);
    expect(moldFinal?.total).toBe(100);
    expect(moldFinal?.available).toBe(100);
    expect(moldFinal?.rented).toBe(0);
  });

  it('prevents renting more than available (§50, within-browser)', async () => {
    const mixer = await itemBySku('MIX-001'); // total 5
    const customer = (await db.customers.toArray())[0];
    await expect(
      checkout({
        customer_id: customer.id,
        start_at: new Date().toISOString(),
        expected_return_at: new Date().toISOString(),
        reminder_at: new Date().toISOString(),
        lines: [line({ item_id: mixer.id, name_en: mixer.name_en, name_si: mixer.name_si, quantity: 6 })],
        advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
      }),
    ).rejects.toThrow(/available/i);
  });
});

describe('damaged returns do not become available (§36)', () => {
  beforeEach(reset);

  it('routes a damaged bulk return to the damaged bucket', async () => {
    const grinder = await itemBySku('GRN-001'); // total 8
    const customer = (await db.customers.toArray())[0];
    const rental = await checkout({
      customer_id: customer.id,
      start_at: new Date().toISOString(),
      expected_return_at: new Date().toISOString(),
      reminder_at: new Date().toISOString(),
      lines: [line({ item_id: grinder.id, name_en: grinder.name_en, name_si: grinder.name_si, quantity: 2 })],
      advance_amount: 0, advance_method: 'CASH', deposit_amount: 0, discount: 0, additional_charges: 0, notes: '', user_id: null,
    });
    const rLine = (await db.rental_items.where('rental_id').equals(rental.id).toArray())[0];
    await processReturn({
      rental_id: rental.id,
      lines: [{ rental_item_id: rLine.id, quantity: 1, condition: 'MAJOR_DAMAGE', damage_note: 'cracked', photo_attachment_ids: [] }],
      notes: '', user_id: null,
    });
    const stock = await db.inventory_stock.get(grinder.id);
    expect(stock?.damaged).toBe(1);
    expect(stock?.rented).toBe(1);
    expect(stock?.total).toBe(8);
    // a maintenance record was opened for the major damage
    expect((await db.maintenance_records.where('item_id').equals(grinder.id).toArray()).length).toBe(1);
  });
});
