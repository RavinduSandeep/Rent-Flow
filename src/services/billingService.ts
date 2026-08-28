import { parseISO, differenceInCalendarDays } from 'date-fns';
import { round2 } from '@/lib/money';
import type { RateType, RentalDayMode } from '@/domain/types';

const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

// Number of *rental days* between two instants under the configured day rule (§17/§18).
// CALENDAR_DAY: each crossed midnight starts a new full day, minimum 1.
//   start 28 Aug, return 28 Aug → 1;  return 29 Aug → 2;  return 30 Aug → 3.
// TWENTYFOUR_HOUR: rolling 24h blocks, minimum 1.
export function rentalDays(startIso: string, endIso: string, mode: RentalDayMode): number {
  const start = parseISO(startIso);
  const end = parseISO(endIso);
  if (end.getTime() <= start.getTime()) return 1;
  if (mode === 'TWENTYFOUR_HOUR') {
    return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / MS_PER_DAY));
  }
  // CALENDAR_DAY (and fallback for HOURLY mode when a daily rate is used)
  return Math.max(1, differenceInCalendarDays(end, start) + 1);
}

export function rentalHours(startIso: string, endIso: string): number {
  const ms = parseISO(endIso).getTime() - parseISO(startIso).getTime();
  return Math.max(1, Math.ceil(ms / MS_PER_HOUR));
}

// How many rate *periods* to charge for a line given its rate type and the day mode.
export function billablePeriods(startIso: string, endIso: string, rateType: RateType, mode: RentalDayMode): number {
  if (rateType === 'HOURLY') return rentalHours(startIso, endIso);
  const days = rentalDays(startIso, endIso, mode);
  if (rateType === 'WEEKLY') return Math.max(1, Math.ceil(days / 7));
  if (rateType === 'MONTHLY') return Math.max(1, Math.ceil(days / 30));
  return days; // DAILY
}

export function lineCharge(unitRate: number, periods: number, quantity: number, discount = 0): number {
  return round2(unitRate * periods * quantity - (discount || 0));
}
