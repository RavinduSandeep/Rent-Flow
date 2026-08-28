import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { nextNumberTx } from './numberingService';
import { moveAsset, moveBulk } from './inventoryService';
import { recomputeRentalStatus } from './rentalService';
import { evaluate } from './reminderService';
import { audit } from './auditService';
import { billablePeriods, lineCharge } from './billingService';
import { round2 } from '@/lib/money';
import type { AssetStatus, ReturnCondition, ReturnItem, ReturnRecord, BusinessSettings } from '@/domain/types';

export interface ReturnLineInput {
  rental_item_id: string;
  quantity: number;
  condition: ReturnCondition;
  damage_note: string;
  photo_attachment_ids: string[];
  damage_charge?: number;
}

export interface ProcessReturnInput {
  rental_id: string;
  lines: ReturnLineInput[];
  notes: string;
  user_id: string | null;
  actual_return_at?: string; // when the equipment physically came back (§16); defaults to now
}

type Bucket = 'available' | 'damaged' | 'maintenance' | 'lost';

function routeCondition(c: ReturnCondition): { asset: AssetStatus; bucket: Bucket } {
  switch (c) {
    case 'GOOD':
      return { asset: 'AVAILABLE', bucket: 'available' };
    case 'MINOR_DAMAGE':
    case 'MAJOR_DAMAGE':
      return { asset: 'DAMAGED', bucket: 'damaged' }; // damaged items do NOT auto-return to available (§36)
    case 'MAINTENANCE_REQUIRED':
      return { asset: 'MAINTENANCE', bucket: 'maintenance' };
    case 'LOST':
    case 'MISSING':
      return { asset: 'LOST', bucket: 'lost' };
  }
}

// Process a (possibly partial) return (§34/§35/§36). Increments returned quantities,
// routes each unit to the right inventory bucket by condition, records damage/maintenance,
// recomputes rental status, then re-evaluates reminders (auto-resolves when outstanding = 0).
export async function processReturn(input: ProcessReturnInput): Promise<ReturnRecord> {
  const settings = (await db.settings.get('settings')) as BusinessSettings;

  const record = await db.transaction(
    'rw',
    [
      db.returns,
      db.return_items,
      db.rental_items,
      db.rentals,
      db.items,
      db.inventory_stock,
      db.inventory_assets,
      db.inventory_movements,
      db.damage_reports,
      db.maintenance_records,
      db.document_sequences,
      db.audit_logs,
    ],
    async () => {
      const rental = await db.rentals.get(input.rental_id);
      if (!rental) throw new Error('Rental not found');

      const activeLines = input.lines.filter((l) => l.quantity > 0);
      if (activeLines.length === 0) throw new Error('Nothing selected to return');

      const returnId = uuid();
      const returnNo = await nextNumberTx(settings?.prefix_return ?? 'RET');
      const ts = now();
      const actualReturn = input.actual_return_at || ts;
      const mode = settings?.rental_day_mode ?? 'CALENDAR_DAY';

      for (const line of activeLines) {
        const ri = await db.rental_items.get(line.rental_item_id);
        if (!ri || ri.rental_id !== input.rental_id) throw new Error('Return line does not belong to this rental');
        const outstanding = ri.quantity - ri.returned_quantity;
        if (line.quantity > outstanding) {
          throw new Error(`Cannot return ${line.quantity} of ${ri.name_en}; only ${outstanding} outstanding`);
        }

        const route = routeCondition(line.condition);
        const ctx = {
          rentalId: input.rental_id,
          customerId: rental.customer_id,
          userId: input.user_id,
          notes: `Return ${returnNo} (${line.condition})`,
        };

        if (ri.asset_id) {
          await moveAsset(ri.asset_id, route.asset, 'RETURN', ctx);
        } else {
          await moveBulk(ri.item_id, 'rented', route.bucket, line.quantity, 'RETURN', ctx);
        }

        ri.returned_quantity += line.quantity;
        if (ri.returned_quantity >= ri.quantity) ri.fully_returned_at = actualReturn;
        await db.rental_items.put(ri);

        // Bill this returned quantity from the line's start to its ACTUAL return date (§17/§19).
        // Fall back to the rental start for rentals created before per-line timestamps existed.
        const lineStart = ri.line_started_at || rental.start_at;
        const periods = billablePeriods(lineStart, actualReturn, ri.rate_type, mode);
        const charge = lineCharge(ri.unit_rate, periods, line.quantity);
        const damageCharge = round2(line.damage_charge || 0);

        const retItem: ReturnItem = {
          id: uuid(),
          return_id: returnId,
          rental_item_id: ri.id,
          item_id: ri.item_id,
          asset_id: ri.asset_id,
          quantity: line.quantity,
          condition: line.condition,
          damage_note: line.damage_note,
          photo_attachment_ids: line.photo_attachment_ids,
          returned_at: actualReturn,
          rental_days_charged: periods,
          line_charge: charge,
          damage_charge: damageCharge,
          created_at: ts,
        };
        await db.return_items.add(retItem);

        // Damage / loss charge report — feeds the final invoice & analytics (§32/§33/§37).
        const isLoss = line.condition === 'LOST' || line.condition === 'MISSING';
        const isDamage = line.condition === 'MINOR_DAMAGE' || line.condition === 'MAJOR_DAMAGE';
        if (isDamage || (isLoss && (line.damage_charge || 0) > 0)) {
          await db.damage_reports.add({
            id: uuid(),
            rental_id: input.rental_id,
            item_id: ri.item_id,
            asset_id: ri.asset_id,
            customer_id: rental.customer_id,
            description: isLoss ? `${line.condition}: ${line.damage_note}` : line.damage_note,
            photo_attachment_ids: line.photo_attachment_ids,
            estimated_charge: round2(line.damage_charge || 0),
            final_charge: round2(line.damage_charge || 0),
            user_id: input.user_id,
            created_at: ts,
          });
        }
        if (line.condition === 'MAINTENANCE_REQUIRED' || line.condition === 'MAJOR_DAMAGE') {
          const mntNo = await nextNumberTx(settings?.prefix_maintenance ?? 'MNT');
          await db.maintenance_records.add({
            id: uuid(),
            maintenance_no: mntNo,
            item_id: ri.item_id,
            asset_id: ri.asset_id,
            problem: line.damage_note || 'Reported on return',
            status: 'REPORTED',
            technician: '',
            parts_cost: 0,
            labor_cost: 0,
            notes: '',
            started_at: null,
            completed_at: null,
            created_at: ts,
          });
        }
      }

      const rec: ReturnRecord = {
        id: returnId,
        return_no: returnNo,
        rental_id: input.rental_id,
        customer_id: rental.customer_id,
        user_id: input.user_id,
        notes: input.notes,
        actual_return_at: actualReturn,
        recorded_at: ts,
        recorded_by: input.user_id,
        created_at: ts,
      };
      await db.returns.add(rec);

      await audit({
        userId: input.user_id,
        action: 'RETURN_PROCESSED',
        entity: 'returns',
        recordId: returnId,
        newValues: { return_no: returnNo, lines: activeLines.length },
      });

      return rec;
    },
  );

  // After committing, recompute rental status and re-evaluate reminders (auto-resolve).
  await recomputeRentalStatus(input.rental_id);
  await evaluate();
  return record;
}

// Close a fully-returned rental (§35/§41).
export async function closeRental(rentalId: string, userId: string | null): Promise<void> {
  const rental = await db.rentals.get(rentalId);
  if (!rental) return;
  if (rental.status !== 'RETURNED') throw new Error('Only fully returned rentals can be closed');
  await db.rentals.update(rentalId, { status: 'CLOSED', actual_closed_at: now(), updated_at: now() });
  await evaluate();
  await audit({ userId, action: 'RENTAL_CLOSED', entity: 'rentals', recordId: rentalId });
}
