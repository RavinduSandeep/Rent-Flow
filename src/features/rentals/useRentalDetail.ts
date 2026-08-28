import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type {
  Rental, RentalItem, Customer, Payment, SecurityDeposit, RentalReminder, RentalFollowup, BusinessSettings, ReturnRecord,
} from '@/domain/types';

export interface RentalDetail {
  rental?: Rental;
  items: RentalItem[];
  customer?: Customer;
  payments: Payment[];
  deposits: SecurityDeposit[];
  reminders: RentalReminder[];
  followups: RentalFollowup[];
  returns: ReturnRecord[];
  settings?: BusinessSettings;
}

export function useRentalDetail(rentalId: string): RentalDetail | undefined {
  return useLiveQuery(async () => {
    const rental = await db.rentals.get(rentalId);
    if (!rental) return { items: [], payments: [], deposits: [], reminders: [], followups: [], returns: [] };
    const [items, customer, payments, deposits, reminders, followups, returns, settings] = await Promise.all([
      db.rental_items.where('rental_id').equals(rentalId).toArray(),
      db.customers.get(rental.customer_id),
      db.payments.where('rental_id').equals(rentalId).toArray(),
      db.security_deposits.where('rental_id').equals(rentalId).toArray(),
      db.rental_reminders.where('rental_id').equals(rentalId).toArray(),
      db.rental_followups.where('rental_id').equals(rentalId).reverse().sortBy('contacted_at'),
      db.returns.where('rental_id').equals(rentalId).toArray(),
      db.settings.get('settings'),
    ]);
    return { rental, items, customer, payments, deposits, reminders, followups, returns, settings: settings as BusinessSettings };
  }, [rentalId]);
}
