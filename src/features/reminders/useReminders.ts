import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { deriveDisplay, type ReminderDisplay } from '@/services/reminderService';
import { now } from '@/lib/ids';
import type { Customer, Rental, RentalItem, RentalReminder } from '@/domain/types';

export interface EnrichedReminder {
  reminder: RentalReminder;
  rental: Rental;
  customer?: Customer;
  outstandingItems: { name_en: string; name_si: string; outstanding: number }[];
  outstandingQty: number;
  display: ReminderDisplay;
  daysOverdue: number;
  balance: number;
  depositHeld: number;
  lastContact?: string;
}

// Loads reminders with derived display state, outstanding items and finance (§17/§18).
export function useReminders(): EnrichedReminder[] | undefined {
  return useLiveQuery(async () => {
    const reminders = await db.rental_reminders.toArray();
    const out: EnrichedReminder[] = [];
    const nowIso = now();
    for (const reminder of reminders) {
      const rental = await db.rentals.get(reminder.rental_id);
      if (!rental) continue;
      const items: RentalItem[] = await db.rental_items.where('rental_id').equals(rental.id).toArray();
      const outstandingItems = items
        .map((i) => ({ name_en: i.name_en, name_si: i.name_si, outstanding: i.quantity - i.returned_quantity }))
        .filter((i) => i.outstanding > 0);
      const outstandingQty = outstandingItems.reduce((s, i) => s + i.outstanding, 0);
      const { display, daysOverdue } = deriveDisplay(reminder, rental.expected_return_at, outstandingQty, nowIso);
      const customer = await db.customers.get(rental.customer_id);
      const payments = await db.payments.where('rental_id').equals(rental.id).toArray();
      const paid = payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
      const deposits = await db.security_deposits.where('rental_id').equals(rental.id).toArray();
      const depositHeld = deposits.reduce((s, dp) => s + (dp.status === 'REFUNDED' || dp.status === 'FORFEITED' ? 0 : dp.amount_held), 0);
      const lastFollowup = await db.rental_followups.where('rental_id').equals(rental.id).reverse().sortBy('contacted_at');

      out.push({
        reminder,
        rental,
        customer,
        outstandingItems,
        outstandingQty,
        display,
        daysOverdue,
        balance: rental.total - paid,
        depositHeld,
        lastContact: lastFollowup[0]?.notes || lastFollowup[0]?.outcome,
      });
    }
    // Most urgent first: overdue → due today → active → others.
    const order: Record<ReminderDisplay, number> = {
      OVERDUE: 0, DUE_TODAY: 1, ACTIVE: 2, CONTACTED: 3, SNOOZED: 4, UPCOMING: 5, RESOLVED: 6, CANCELLED: 7,
    };
    return out.sort((a, b) => order[a.display] - order[b.display] || b.daysOverdue - a.daysOverdue);
  }, []);
}
