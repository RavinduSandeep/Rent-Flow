import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { nextNumberTx, nextNumber } from './numberingService';
import { audit } from './auditService';
import { daysOverdue, isPast, isSameDayAsToday } from '@/lib/dates';
import type {
  RentalReminder,
  RentalFollowup,
  ContactMethod,
  ReminderStatus,
} from '@/domain/types';

// Display buckets derived on read (§16). These are NOT persisted — persisted status is
// the lifecycle state; the display bucket is computed from dates + outstanding.
export type ReminderDisplay = 'UPCOMING' | 'DUE_TODAY' | 'ACTIVE' | 'OVERDUE' | 'CONTACTED' | 'SNOOZED' | 'RESOLVED' | 'CANCELLED';

export async function createReturnReminderTx(params: {
  rentalId: string;
  customerId: string;
  reminderAt: string;
  userId: string | null;
  prefix: string;
}): Promise<RentalReminder> {
  const reminderNo = await nextNumberTx(params.prefix);
  const ts = now();
  const reminder: RentalReminder = {
    id: uuid(),
    reminder_no: reminderNo,
    rental_id: params.rentalId,
    customer_id: params.customerId,
    reminder_type: 'RETURN_REMINDER',
    reminder_at: params.reminderAt,
    original_reminder_at: params.reminderAt,
    status: 'UPCOMING',
    priority: 'NORMAL',
    message: 'Equipment return reminder',
    assigned_to: params.userId,
    triggered_at: null,
    contacted_at: null,
    snoozed_until: null,
    resolved_at: null,
    resolved_reason: '',
    created_by: params.userId,
    updated_by: params.userId,
    created_at: ts,
    updated_at: ts,
  };
  await db.rental_reminders.add(reminder);
  return reminder;
}

async function outstandingQty(rentalId: string): Promise<number> {
  const items = await db.rental_items.where('rental_id').equals(rentalId).toArray();
  return items.reduce((s, i) => s + (i.quantity - i.returned_quantity), 0);
}

// Re-evaluate persisted reminder lifecycle statuses (§13/§14/§44). Runs on app load,
// on a periodic tick, and after every checkout/return. This is what makes reminders
// reliable without the browser tab needing to stay open — the DB is the source of truth.
export async function evaluate(nowIso = now()): Promise<void> {
  const openStatuses: ReminderStatus[] = ['UPCOMING', 'ACTIVE', 'CONTACTED', 'SNOOZED'];
  const open = await db.rental_reminders.where('status').anyOf(openStatuses).toArray();

  for (const r of open) {
    const rental = await db.rentals.get(r.rental_id);
    const outstanding = rental ? await outstandingQty(r.rental_id) : 0;
    const closed = !rental || rental.status === 'CANCELLED' || rental.status === 'CLOSED';

    let next: Partial<RentalReminder> | null = null;

    if (closed || outstanding === 0) {
      // §14/§63 auto-resolve — history is preserved, only status changes.
      if (r.status !== 'RESOLVED') {
        next = { status: 'RESOLVED', resolved_at: nowIso, resolved_reason: 'All items returned' };
      }
    } else if (r.status === 'SNOOZED' && r.snoozed_until && !isPast(r.snoozed_until, nowIso)) {
      // still snoozed — leave as is
    } else if (r.status === 'UPCOMING' && !isPast(r.reminder_at, nowIso) && r.reminder_at > nowIso) {
      // not yet due
    } else if (r.status === 'UPCOMING') {
      next = { status: 'ACTIVE', triggered_at: nowIso };
    } else if (r.status === 'SNOOZED') {
      // snooze elapsed -> becomes active again
      next = { status: 'ACTIVE', triggered_at: r.triggered_at ?? nowIso };
    }

    if (next) {
      await db.rental_reminders.update(r.id, { ...next, updated_at: nowIso });
    }
  }
}

// Compute the display bucket + overdue days for one reminder (used by the UI).
export function deriveDisplay(
  r: RentalReminder,
  rentalExpectedReturnAt: string,
  outstanding: number,
  nowIso = now(),
): { display: ReminderDisplay; daysOverdue: number } {
  if (r.status === 'RESOLVED') return { display: 'RESOLVED', daysOverdue: 0 };
  if (r.status === 'CANCELLED') return { display: 'CANCELLED', daysOverdue: 0 };
  if (outstanding === 0) return { display: 'RESOLVED', daysOverdue: 0 };

  const overdueDays = daysOverdue(rentalExpectedReturnAt, nowIso);
  const isOverdue = isPast(rentalExpectedReturnAt, nowIso);

  if (r.status === 'SNOOZED' && r.snoozed_until && !isPast(r.snoozed_until, nowIso)) {
    return { display: 'SNOOZED', daysOverdue: overdueDays };
  }
  if (r.status === 'CONTACTED') return { display: 'CONTACTED', daysOverdue: overdueDays };
  if (isOverdue) return { display: 'OVERDUE', daysOverdue: overdueDays };
  if (r.status === 'UPCOMING' && r.reminder_at > nowIso && !isSameDayAsToday(r.reminder_at)) {
    return { display: 'UPCOMING', daysOverdue: 0 };
  }
  if (isSameDayAsToday(r.reminder_at)) return { display: 'DUE_TODAY', daysOverdue: 0 };
  return { display: 'ACTIVE', daysOverdue: overdueDays };
}

export async function markContacted(reminderId: string, userId: string | null): Promise<void> {
  await db.rental_reminders.update(reminderId, {
    status: 'CONTACTED',
    contacted_at: now(),
    updated_by: userId,
    updated_at: now(),
  });
  await audit({ userId, action: 'REMINDER_CONTACTED', entity: 'rental_reminders', recordId: reminderId });
}

export async function snooze(reminderId: string, untilIso: string, reason: string, userId: string | null): Promise<void> {
  const r = await db.rental_reminders.get(reminderId);
  if (!r) return;
  await db.rental_reminders.update(reminderId, {
    status: 'SNOOZED',
    snoozed_until: untilIso,
    reminder_at: untilIso,
    updated_by: userId,
    updated_at: now(),
    message: reason ? `${r.message} · ${reason}` : r.message,
  });
  await audit({
    userId,
    action: 'REMINDER_SNOOZED',
    entity: 'rental_reminders',
    recordId: reminderId,
    oldValues: { reminder_at: r.reminder_at },
    newValues: { snoozed_until: untilIso },
    reason,
  });
}

// Change reminder date, preserving the original (§21).
export async function reschedule(reminderId: string, newIso: string, userId: string | null): Promise<void> {
  const r = await db.rental_reminders.get(reminderId);
  if (!r) return;
  await db.rental_reminders.update(reminderId, {
    reminder_at: newIso,
    status: 'UPCOMING',
    snoozed_until: null,
    updated_by: userId,
    updated_at: now(),
  });
  await audit({
    userId,
    action: 'REMINDER_RESCHEDULED',
    entity: 'rental_reminders',
    recordId: reminderId,
    oldValues: { reminder_at: r.reminder_at },
    newValues: { reminder_at: newIso },
  });
}

// Record a customer contact and optionally schedule the next follow-up (§20/§22).
export async function addFollowup(params: {
  rentalId: string;
  reminderId: string | null;
  customerId: string;
  method: ContactMethod;
  outcome: string;
  notes: string;
  nextFollowupAt: string | null;
  userId: string | null;
}): Promise<RentalFollowup> {
  const ts = now();
  const followup: RentalFollowup = {
    id: uuid(),
    rental_id: params.rentalId,
    reminder_id: params.reminderId,
    customer_id: params.customerId,
    contact_method: params.method,
    contacted_at: ts,
    contacted_by: params.userId,
    outcome: params.outcome,
    notes: params.notes,
    next_followup_at: params.nextFollowupAt,
    created_at: ts,
  };
  await db.rental_followups.add(followup);

  if (params.reminderId) {
    await markContacted(params.reminderId, params.userId);
    if (params.nextFollowupAt) {
      await db.rental_reminders.update(params.reminderId, {
        reminder_at: params.nextFollowupAt,
        status: 'SNOOZED',
        snoozed_until: params.nextFollowupAt,
        updated_at: ts,
      });
    }
  }

  await audit({
    userId: params.userId,
    action: 'CUSTOMER_CONTACTED',
    entity: 'rental_followups',
    recordId: followup.id,
    newValues: { method: params.method, next: params.nextFollowupAt },
  });
  return followup;
}

// Create a new REM number outside a transaction (used by ad-hoc custom reminders).
export async function nextReminderNo(prefix = 'REM'): Promise<string> {
  return nextNumber(prefix);
}
