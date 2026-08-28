import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';

export type CalEventType =
  | 'RENTAL_START'
  | 'RETURN_DUE'
  | 'OVERDUE'
  | 'RESERVATION'
  | 'REMINDER'
  | 'FOLLOWUP'
  | 'MAINTENANCE';

export interface CalEvent {
  id: string;
  type: CalEventType;
  at: string; // ISO
  day: string; // yyyy-MM-dd
  title: string;
  subtitle: string;
  rental_id?: string;
  customer_id?: string;
  reservation_id?: string;
}

export const TYPE_META: Record<CalEventType, { label: string; icon: string; dot: string; chip: string }> = {
  RENTAL_START: { label: 'Rental start', icon: '▶', dot: 'bg-blue-500', chip: 'bg-blue-100 text-blue-700' },
  RETURN_DUE: { label: 'Return due', icon: '⮌', dot: 'bg-amber-500', chip: 'bg-amber-100 text-amber-800' },
  OVERDUE: { label: 'Overdue', icon: '⚠', dot: 'bg-red-500', chip: 'bg-red-100 text-red-700' },
  RESERVATION: { label: 'Reservation', icon: '⌂', dot: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-700' },
  REMINDER: { label: 'Reminder', icon: '◷', dot: 'bg-purple-500', chip: 'bg-purple-100 text-purple-700' },
  FOLLOWUP: { label: 'Follow-up', icon: '☎', dot: 'bg-cyan-500', chip: 'bg-cyan-100 text-cyan-700' },
  MAINTENANCE: { label: 'Maintenance', icon: '⚙', dot: 'bg-slate-500', chip: 'bg-slate-200 text-slate-700' },
};

const dayOf = (iso: string) => iso.slice(0, 10);

// Aggregates every operational date across the business into one calendar event stream (§43).
export function useCalendarEvents(): CalEvent[] | undefined {
  return useLiveQuery(async () => {
    const nowIso = new Date().toISOString();
    const events: CalEvent[] = [];

    const [rentals, reservations, reminders, followups, maintenance, customers] = await Promise.all([
      db.rentals.toArray(),
      db.reservations.toArray(),
      db.rental_reminders.toArray(),
      db.rental_followups.toArray(),
      db.maintenance_records.toArray(),
      db.customers.toArray(),
    ]);
    const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
    const nameFor = (id: string) => {
      const c = cmap[id];
      return c ? c.company_name || c.full_name : '—';
    };

    for (const r of rentals) {
      if (r.status === 'CANCELLED') continue;
      const open = r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED';
      events.push({ id: `${r.id}-start`, type: 'RENTAL_START', at: r.start_at, day: dayOf(r.start_at), title: r.rental_no, subtitle: nameFor(r.customer_id), rental_id: r.id, customer_id: r.customer_id });
      if (open) {
        const overdue = r.expected_return_at < nowIso;
        events.push({ id: `${r.id}-return`, type: overdue ? 'OVERDUE' : 'RETURN_DUE', at: r.expected_return_at, day: dayOf(r.expected_return_at), title: r.rental_no, subtitle: nameFor(r.customer_id), rental_id: r.id, customer_id: r.customer_id });
      }
    }

    for (const rem of reminders) {
      if (rem.status === 'RESOLVED' || rem.status === 'CANCELLED') continue;
      events.push({ id: `${rem.id}-rem`, type: 'REMINDER', at: rem.reminder_at, day: dayOf(rem.reminder_at), title: 'Reminder', subtitle: nameFor(rem.customer_id), rental_id: rem.rental_id, customer_id: rem.customer_id });
    }

    for (const f of followups) {
      if (!f.next_followup_at) continue;
      events.push({ id: `${f.id}-fu`, type: 'FOLLOWUP', at: f.next_followup_at, day: dayOf(f.next_followup_at), title: 'Follow-up', subtitle: nameFor(f.customer_id), rental_id: f.rental_id, customer_id: f.customer_id });
    }

    for (const res of reservations) {
      if (res.status === 'CANCELLED' || res.status === 'CONVERTED_TO_RENTAL') continue;
      events.push({ id: `${res.id}-res`, type: 'RESERVATION', at: res.expected_start_at, day: dayOf(res.expected_start_at), title: res.reservation_no, subtitle: nameFor(res.customer_id), reservation_id: res.id, customer_id: res.customer_id });
    }

    for (const m of maintenance) {
      if (m.status === 'COMPLETED' || m.status === 'CANCELLED') continue;
      const at = m.started_at || m.created_at;
      events.push({ id: `${m.id}-mnt`, type: 'MAINTENANCE', at, day: dayOf(at), title: m.maintenance_no, subtitle: m.problem || 'Maintenance', reservation_id: undefined });
    }

    return events.sort((a, b) => a.at.localeCompare(b.at));
  }, []);
}
