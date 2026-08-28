import {
  format,
  parseISO,
  differenceInCalendarDays,
  differenceInHours,
  isToday,
  isBefore,
  addDays,
} from 'date-fns';

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'dd MMM yyyy, h:mm a');
  } catch {
    return '—';
  }
}

// Combine a yyyy-MM-dd date input and an HH:mm time input into an ISO string.
export function combineDateTime(dateStr: string, timeStr: string): string {
  const time = timeStr && /^\d{2}:\d{2}/.test(timeStr) ? timeStr : '09:00';
  return new Date(`${dateStr}T${time}:00`).toISOString();
}

export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'yyyy-MM-dd');
  } catch {
    return '';
  }
}

export function toTimeInput(iso: string | null | undefined): string {
  if (!iso) return '09:00';
  try {
    return format(parseISO(iso), 'HH:mm');
  } catch {
    return '09:00';
  }
}

// Whole days overdue relative to `nowIso` (0 if not past). §23
export function daysOverdue(expectedReturnIso: string, nowIso: string): number {
  const d = differenceInCalendarDays(parseISO(nowIso), parseISO(expectedReturnIso));
  return d > 0 ? d : 0;
}

export function hoursOverdue(expectedReturnIso: string, nowIso: string): number {
  const h = differenceInHours(parseISO(nowIso), parseISO(expectedReturnIso));
  return h > 0 ? h : 0;
}

export function isPast(iso: string, nowIso: string): boolean {
  return isBefore(parseISO(iso), parseISO(nowIso));
}

export function isSameDayAsToday(iso: string): boolean {
  try {
    return isToday(parseISO(iso));
  } catch {
    return false;
  }
}

export { addDays, parseISO, differenceInCalendarDays };
