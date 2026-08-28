import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { round2 } from '@/lib/money';
import { nextNumberTx } from './numberingService';
import { availableQuantity, moveAsset, moveBulk } from './inventoryService';
import { createReturnReminderTx, evaluate } from './reminderService';
import { audit } from './auditService';
import type {
  Rental,
  RentalItem,
  RateType,
  Condition,
  BusinessSettings,
} from '@/domain/types';

export interface CheckoutLineInput {
  item_id: string;
  name_en: string;
  name_si: string;
  asset_id: string | null; // required for serialized
  quantity: number;
  rate_type: RateType;
  unit_rate: number;
  duration_units: number;
  discount: number;
  deposit_each: number;
  condition_out: Condition;
  accessories: string;
  notes: string;
}

export interface CheckoutInput {
  customer_id: string;
  start_at: string;
  expected_return_at: string;
  reminder_at: string;
  lines: CheckoutLineInput[];
  advance_amount: number;
  advance_method: 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER';
  deposit_amount: number;
  discount: number;
  additional_charges: number;
  notes: string;
  user_id: string | null;
}

export function lineTotal(line: Pick<CheckoutLineInput, 'unit_rate' | 'duration_units' | 'quantity' | 'discount'>): number {
  return round2(line.unit_rate * line.duration_units * line.quantity - (line.discount || 0));
}

export function computeTotals(
  lines: CheckoutLineInput[],
  discount: number,
  additionalCharges: number,
  taxPercent: number,
) {
  const subtotal = round2(lines.reduce((s, l) => s + lineTotal(l), 0));
  const taxable = Math.max(0, subtotal - (discount || 0) + (additionalCharges || 0));
  const tax = round2((taxable * (taxPercent || 0)) / 100);
  const total = round2(taxable + tax);
  const deposit_total = round2(lines.reduce((s, l) => s + (l.deposit_each || 0) * l.quantity, 0));
  return { subtotal, tax, total, deposit_total };
}

// Sum of outstanding (rented but not yet returned) quantity across a rental's lines.
export async function outstandingForRental(rentalId: string): Promise<number> {
  const items = await db.rental_items.where('rental_id').equals(rentalId).toArray();
  return items.reduce((s, i) => s + (i.quantity - i.returned_quantity), 0);
}

// Atomic checkout (§27, §50). Re-validates availability inside the transaction so a
// concurrent (in-browser) checkout cannot oversell. Emits inventory movements, deposit
// ledger, advance payment and a return reminder.
export async function checkout(input: CheckoutInput): Promise<Rental> {
  const settings = (await db.settings.get('settings')) as BusinessSettings;
  const taxPercent = settings?.tax_percent ?? 0;
  const totals = computeTotals(input.lines, input.discount, input.additional_charges, taxPercent);

  return db.transaction(
    'rw',
    [
      db.rentals,
      db.rental_items,
      db.items,
      db.inventory_stock,
      db.inventory_assets,
      db.inventory_movements,
      db.security_deposits,
      db.deposit_transactions,
      db.payments,
      db.rental_reminders,
      db.document_sequences,
      db.customers,
      db.audit_logs,
    ],
    async () => {
      if (input.lines.length === 0) throw new Error('Add at least one item to the rental');

      // 1) Re-validate availability for every line against current data.
      for (const line of input.lines) {
        if (line.quantity <= 0) throw new Error('Quantity must be greater than zero');
        if (line.asset_id) {
          const asset = await db.inventory_assets.get(line.asset_id);
          if (!asset || asset.status !== 'AVAILABLE') {
            throw new Error(`Serialized unit ${asset?.asset_code ?? ''} is no longer available`);
          }
        } else {
          const avail = await availableQuantity(line.item_id);
          if (avail < line.quantity) {
            throw new Error(`Only ${avail} available for ${line.name_en} — cannot rent ${line.quantity}`);
          }
        }
      }

      const rentalId = uuid();
      const rentalNo = await nextNumberTx(settings?.prefix_rental ?? 'RNT');
      const ts = now();

      const rental: Rental = {
        id: rentalId,
        rental_no: rentalNo,
        customer_id: input.customer_id,
        status: 'CHECKED_OUT',
        start_at: input.start_at,
        expected_return_at: input.expected_return_at,
        reminder_at: input.reminder_at,
        actual_closed_at: null,
        subtotal: totals.subtotal,
        discount: round2(input.discount || 0),
        additional_charges: round2(input.additional_charges || 0),
        tax: totals.tax,
        total: totals.total,
        deposit_total: round2(input.deposit_amount || 0),
        notes: input.notes,
        created_by: input.user_id,
        created_at: ts,
        updated_at: ts,
        search_blob: '',
      };

      // 2) Lines + inventory transitions
      for (const line of input.lines) {
        const ri: RentalItem = {
          id: uuid(),
          rental_id: rentalId,
          item_id: line.item_id,
          name_en: line.name_en,
          name_si: line.name_si,
          asset_id: line.asset_id,
          quantity: line.quantity,
          returned_quantity: 0,
          rate_type: line.rate_type,
          unit_rate: line.unit_rate,
          duration_units: line.duration_units,
          discount: round2(line.discount || 0),
          deposit_each: round2(line.deposit_each || 0),
          line_total: lineTotal(line),
          condition_out: line.condition_out,
          accessories: line.accessories,
          notes: line.notes,
          line_started_at: input.start_at,
          added_at: ts,
          added_by: input.user_id,
          fully_returned_at: null,
        };
        await db.rental_items.add(ri);

        const ctx = { rentalId, customerId: input.customer_id, userId: input.user_id, notes: `Checkout ${rentalNo}` };
        if (line.asset_id) {
          await moveAsset(line.asset_id, 'RENTED', 'CHECKOUT', ctx);
        } else {
          await moveBulk(line.item_id, 'available', 'rented', line.quantity, 'CHECKOUT', ctx);
        }
      }

      rental.search_blob = rentalNo.toLowerCase();
      await db.rentals.add(rental);

      // 3) Security deposit ledger (§30) — separate from payments.
      if (input.deposit_amount > 0) {
        const depId = uuid();
        await db.security_deposits.add({
          id: depId,
          rental_id: rentalId,
          customer_id: input.customer_id,
          amount_held: round2(input.deposit_amount),
          status: 'HELD',
          created_at: ts,
          updated_at: ts,
        });
        await db.deposit_transactions.add({
          id: uuid(),
          deposit_id: depId,
          rental_id: rentalId,
          type: 'HOLD',
          amount: round2(input.deposit_amount),
          reason: 'Deposit collected at checkout',
          user_id: input.user_id,
          created_at: ts,
        });
      }

      // 4) Advance payment (§29) — separate from deposit.
      if (input.advance_amount > 0) {
        const payNo = await nextNumberTx(settings?.prefix_payment ?? 'PAY');
        await db.payments.add({
          id: uuid(),
          payment_no: payNo,
          rental_id: rentalId,
          customer_id: input.customer_id,
          kind: 'ADVANCE',
          amount: round2(input.advance_amount),
          method: input.advance_method,
          reference: '',
          user_id: input.user_id,
          notes: 'Advance at checkout',
          created_at: ts,
        });
      }

      // 5) Return reminder (§12/§13). Status derived later by reminderService.evaluate.
      await createReturnReminderTx({
        rentalId,
        customerId: input.customer_id,
        reminderAt: input.reminder_at,
        userId: input.user_id,
        prefix: settings?.prefix_reminder ?? 'REM',
      });

      await audit({
        userId: input.user_id,
        action: 'RENTAL_CHECKOUT',
        entity: 'rentals',
        recordId: rentalId,
        newValues: { rental_no: rentalNo, total: totals.total },
      });

      return rental;
    },
  );
}

// --- Same-day rental merge (§1–§5) -----------------------------------------

// Find an active rental for a customer created on the same calendar day as `dateIso`.
export async function findSameDayActiveRental(customerId: string, dateIso = now()): Promise<Rental | undefined> {
  const day = dateIso.slice(0, 10);
  const rentals = await db.rentals.where('customer_id').equals(customerId).toArray();
  return rentals.find(
    (r) =>
      (r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED') &&
      r.created_at.slice(0, 10) === day,
  );
}

// Add items to an EXISTING rental (§3). Atomic; re-validates availability, snapshots each
// added line with its own start/added timestamps, moves inventory, and updates totals.
export async function addItemsToRental(
  rentalId: string,
  newLines: CheckoutLineInput[],
  userId: string | null,
  deposit_extra = 0,
): Promise<Rental> {
  return db.transaction(
    'rw',
    [
      db.rentals,
      db.rental_items,
      db.items,
      db.inventory_stock,
      db.inventory_assets,
      db.inventory_movements,
      db.security_deposits,
      db.deposit_transactions,
      db.audit_logs,
      db.settings,
    ],
    async () => {
      const rental = await db.rentals.get(rentalId);
      if (!rental) throw new Error('Rental not found');
      if (rental.status !== 'CHECKED_OUT' && rental.status !== 'PARTIALLY_RETURNED') {
        throw new Error('Items can only be added to an active rental');
      }
      if (newLines.length === 0) throw new Error('No items selected');

      const ts = now();
      for (const line of newLines) {
        if (line.quantity <= 0) throw new Error('Quantity must be greater than zero');
        if (line.asset_id) {
          const asset = await db.inventory_assets.get(line.asset_id);
          if (!asset || asset.status !== 'AVAILABLE') throw new Error(`Serialized unit ${asset?.asset_code ?? ''} is no longer available`);
        } else {
          const avail = await availableQuantity(line.item_id);
          if (avail < line.quantity) throw new Error(`Only ${avail} available for ${line.name_en}`);
        }
        const ri: RentalItem = {
          id: uuid(),
          rental_id: rentalId,
          item_id: line.item_id,
          name_en: line.name_en,
          name_si: line.name_si,
          asset_id: line.asset_id,
          quantity: line.quantity,
          returned_quantity: 0,
          rate_type: line.rate_type,
          unit_rate: line.unit_rate,
          duration_units: line.duration_units,
          discount: round2(line.discount || 0),
          deposit_each: round2(line.deposit_each || 0),
          line_total: lineTotal(line),
          condition_out: line.condition_out,
          accessories: line.accessories,
          notes: line.notes,
          line_started_at: ts, // added items start their clock now (§5)
          added_at: ts,
          added_by: userId,
          fully_returned_at: null,
        };
        await db.rental_items.add(ri);
        const ctx = { rentalId, customerId: rental.customer_id, userId, notes: `Added to ${rental.rental_no}` };
        if (line.asset_id) await moveAsset(line.asset_id, 'RENTED', 'CHECKOUT', ctx);
        else await moveBulk(line.item_id, 'available', 'rented', line.quantity, 'CHECKOUT', ctx);
      }

      // Recompute money summary from all lines.
      const allLines = await db.rental_items.where('rental_id').equals(rentalId).toArray();
      rental.subtotal = round2(allLines.reduce((s, l) => s + l.line_total, 0));
      const taxable = Math.max(0, rental.subtotal - rental.discount + rental.additional_charges);
      const settings = await db.settings.get('settings');
      rental.tax = round2((taxable * (settings?.tax_percent ?? 0)) / 100);
      rental.total = round2(taxable + rental.tax);
      rental.deposit_total = round2(rental.deposit_total + (deposit_extra || 0));
      rental.updated_at = ts;
      await db.rentals.put(rental);

      if (deposit_extra > 0) {
        const depId = uuid();
        await db.security_deposits.add({
          id: depId, rental_id: rentalId, customer_id: rental.customer_id,
          amount_held: round2(deposit_extra), status: 'HELD', created_at: ts, updated_at: ts,
        });
        await db.deposit_transactions.add({
          id: uuid(), deposit_id: depId, rental_id: rentalId, type: 'HOLD',
          amount: round2(deposit_extra), reason: 'Deposit for added items', user_id: userId, created_at: ts,
        });
      }

      await audit({
        userId, action: 'RENTAL_ITEMS_ADDED', entity: 'rentals', recordId: rentalId,
        newValues: { added: newLines.length, rental_no: rental.rental_no },
      });
      return rental;
    },
  );
}

// Recompute rental status from returned quantities (called after each return).
export async function recomputeRentalStatus(rentalId: string): Promise<Rental | undefined> {
  const rental = await db.rentals.get(rentalId);
  if (!rental) return undefined;
  const items = await db.rental_items.where('rental_id').equals(rentalId).toArray();
  const totalQty = items.reduce((s, i) => s + i.quantity, 0);
  const returnedQty = items.reduce((s, i) => s + i.returned_quantity, 0);
  let status = rental.status;
  if (returnedQty === 0) {
    status = 'CHECKED_OUT';
  } else if (returnedQty < totalQty) {
    status = 'PARTIALLY_RETURNED';
  } else {
    status = 'RETURNED';
  }
  rental.status = status;
  rental.updated_at = now();
  if (status === 'RETURNED') rental.actual_closed_at = now();
  await db.rentals.put(rental);
  return rental;
}

// --- Editing an open rental before it is closed (§4/§56/§70) -----------------

function assertEditable(rental: Rental) {
  if (rental.status === 'CLOSED' || rental.status === 'CANCELLED') {
    throw new Error('A closed or cancelled rental can no longer be edited');
  }
}

// Recompute the money summary from the current lines (call inside a tx that includes
// rentals, rental_items and settings).
async function recomputeRentalTotals(rentalId: string): Promise<void> {
  const rental = await db.rentals.get(rentalId);
  if (!rental) return;
  const lines = await db.rental_items.where('rental_id').equals(rentalId).toArray();
  const settings = await db.settings.get('settings');
  rental.subtotal = round2(lines.reduce((s, l) => s + l.line_total, 0));
  const taxable = Math.max(0, rental.subtotal - rental.discount + rental.additional_charges);
  rental.tax = round2((taxable * (settings?.tax_percent ?? 0)) / 100);
  rental.total = round2(taxable + rental.tax);
  rental.updated_at = now();
  await db.rentals.put(rental);
}

export interface RentalMetaPatch {
  expected_return_at?: string;
  reminder_at?: string;
  notes?: string;
  discount?: number;
  additional_charges?: number;
}

// Edit rental header fields (dates, reminder, notes, discount, charges). Optionally keep
// the reminder aligned with a new expected-return date (§56). Keeps the linked reminder
// row in step and re-evaluates it.
export async function updateRentalMeta(
  rentalId: string,
  patch: RentalMetaPatch,
  syncReminderToReturn: boolean,
  userId: string | null,
): Promise<void> {
  await db.transaction('rw', [db.rentals, db.rental_items, db.settings, db.rental_reminders, db.audit_logs], async () => {
    const rental = await db.rentals.get(rentalId);
    if (!rental) throw new Error('Rental not found');
    assertEditable(rental);
    const old = { expected_return_at: rental.expected_return_at, reminder_at: rental.reminder_at };

    if (patch.expected_return_at !== undefined) rental.expected_return_at = patch.expected_return_at;
    if (patch.notes !== undefined) rental.notes = patch.notes;
    if (patch.discount !== undefined) rental.discount = round2(patch.discount);
    if (patch.additional_charges !== undefined) rental.additional_charges = round2(patch.additional_charges);
    if (syncReminderToReturn && patch.expected_return_at !== undefined) rental.reminder_at = patch.expected_return_at;
    else if (patch.reminder_at !== undefined) rental.reminder_at = patch.reminder_at;
    await db.rentals.put(rental);
    await recomputeRentalTotals(rentalId);

    // keep the active reminder row aligned
    const reminders = await db.rental_reminders.where('rental_id').equals(rentalId).toArray();
    for (const rem of reminders) {
      if (rem.status !== 'RESOLVED' && rem.status !== 'CANCELLED') {
        await db.rental_reminders.update(rem.id, { reminder_at: rental.reminder_at, status: 'UPCOMING', snoozed_until: null, updated_at: now() });
      }
    }
    await audit({ userId, action: 'RENTAL_EDITED', entity: 'rentals', recordId: rentalId, oldValues: old, newValues: { expected_return_at: rental.expected_return_at, reminder_at: rental.reminder_at } });
  });
  await evaluate();
}

// Edit a single rental line: change quantity (bulk only, with inventory reversal for
// reductions / availability check for increases) and/or rate fields.
export async function updateRentalLine(
  rentalItemId: string,
  patch: { quantity?: number; unit_rate?: number; rate_type?: RateType; duration_units?: number },
  userId: string | null,
): Promise<void> {
  let rentalId = '';
  await db.transaction('rw', [db.rentals, db.rental_items, db.items, db.inventory_stock, db.inventory_assets, db.inventory_movements, db.settings, db.audit_logs], async () => {
    const ri = await db.rental_items.get(rentalItemId);
    if (!ri) throw new Error('Line not found');
    const rental = await db.rentals.get(ri.rental_id);
    if (!rental) throw new Error('Rental not found');
    assertEditable(rental);
    rentalId = rental.id;
    const ctx = { rentalId: rental.id, customerId: rental.customer_id, userId, notes: `Edit ${rental.rental_no}` };

    if (patch.quantity !== undefined && patch.quantity !== ri.quantity) {
      if (ri.asset_id) throw new Error('A serialized unit has a fixed quantity of 1');
      const newQ = patch.quantity;
      if (newQ < ri.returned_quantity) throw new Error(`Quantity cannot be below the already-returned amount (${ri.returned_quantity})`);
      if (newQ < 1) throw new Error('Quantity must be at least 1 — use Remove to delete the line');
      const delta = newQ - ri.quantity;
      if (delta > 0) {
        const avail = await availableQuantity(ri.item_id);
        if (avail < delta) throw new Error(`Only ${avail} available to add`);
        await moveBulk(ri.item_id, 'available', 'rented', delta, 'CHECKOUT', ctx);
      } else {
        await moveBulk(ri.item_id, 'rented', 'available', -delta, 'ADJUSTMENT', ctx);
      }
      ri.quantity = newQ;
    }
    if (patch.unit_rate !== undefined) ri.unit_rate = round2(patch.unit_rate);
    if (patch.rate_type !== undefined) ri.rate_type = patch.rate_type;
    if (patch.duration_units !== undefined) ri.duration_units = patch.duration_units;
    ri.line_total = lineTotal({ unit_rate: ri.unit_rate, duration_units: ri.duration_units, quantity: ri.quantity, discount: ri.discount });
    await db.rental_items.put(ri);
    await recomputeRentalTotals(rental.id);
    await audit({ userId, action: 'RENTAL_LINE_EDITED', entity: 'rental_items', recordId: rentalItemId, newValues: { quantity: ri.quantity, unit_rate: ri.unit_rate } });
  });
  if (rentalId) await recomputeRentalStatus(rentalId);
}

// Remove a line that has not been returned at all — reverses its inventory (§70).
export async function removeRentalLine(rentalItemId: string, userId: string | null): Promise<void> {
  let rentalId = '';
  await db.transaction('rw', [db.rentals, db.rental_items, db.items, db.inventory_stock, db.inventory_assets, db.inventory_movements, db.settings, db.audit_logs], async () => {
    const ri = await db.rental_items.get(rentalItemId);
    if (!ri) throw new Error('Line not found');
    const rental = await db.rentals.get(ri.rental_id);
    if (!rental) throw new Error('Rental not found');
    assertEditable(rental);
    if (ri.returned_quantity > 0) throw new Error('This line already has returns — reduce its quantity instead of removing it');
    rentalId = rental.id;
    const ctx = { rentalId: rental.id, customerId: rental.customer_id, userId, notes: `Removed from ${rental.rental_no}` };
    if (ri.asset_id) await moveAsset(ri.asset_id, 'AVAILABLE', 'ADJUSTMENT', ctx);
    else await moveBulk(ri.item_id, 'rented', 'available', ri.quantity, 'ADJUSTMENT', ctx);
    await db.rental_items.delete(rentalItemId);
    await recomputeRentalTotals(rental.id);
    await audit({ userId, action: 'RENTAL_LINE_REMOVED', entity: 'rental_items', recordId: rentalItemId, oldValues: { item: ri.name_en, quantity: ri.quantity } });
  });
  if (rentalId) await recomputeRentalStatus(rentalId);
}
