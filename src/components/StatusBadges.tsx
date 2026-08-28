import { Badge } from './ui';
import type { AssetStatus, RentalStatus } from '@/domain/types';
import type { ReminderDisplay } from '@/services/reminderService';

export function RentalStatusBadge({ status }: { status: RentalStatus }) {
  const map: Record<RentalStatus, string> = {
    DRAFT: 'slate',
    RESERVED: 'purple',
    READY: 'blue',
    CHECKED_OUT: 'blue',
    PARTIALLY_RETURNED: 'amber',
    RETURNED: 'green',
    CANCELLED: 'slate',
    CLOSED: 'slate',
  };
  return <Badge color={map[status]}>{status.replace(/_/g, ' ')}</Badge>;
}

export function AssetStatusBadge({ status }: { status: AssetStatus }) {
  const map: Record<AssetStatus, string> = {
    AVAILABLE: 'green',
    RESERVED: 'purple',
    RENTED: 'blue',
    MAINTENANCE: 'amber',
    DAMAGED: 'red',
    LOST: 'red',
    RETIRED: 'slate',
  };
  return <Badge color={map[status]}>{status}</Badge>;
}

export function ReminderBadge({ display }: { display: ReminderDisplay }) {
  const map: Record<ReminderDisplay, string> = {
    UPCOMING: 'blue',
    DUE_TODAY: 'amber',
    ACTIVE: 'amber',
    OVERDUE: 'red',
    CONTACTED: 'purple',
    SNOOZED: 'slate',
    RESOLVED: 'green',
    CANCELLED: 'slate',
  };
  return <Badge color={map[display]}>{display.replace(/_/g, ' ')}</Badge>;
}
