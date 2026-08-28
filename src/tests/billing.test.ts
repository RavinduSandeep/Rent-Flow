import { describe, expect, it } from 'vitest';
import { rentalDays, billablePeriods } from '@/services/billingService';

const at = (d: string, t = '10:00') => new Date(`${d}T${t}:00`).toISOString();

describe('calendar-day rental billing (§17/§18)', () => {
  it('charges a full day per crossed calendar day', () => {
    expect(rentalDays(at('2026-08-28'), at('2026-08-28', '23:59'), 'CALENDAR_DAY')).toBe(1);
    expect(rentalDays(at('2026-08-28'), at('2026-08-29'), 'CALENDAR_DAY')).toBe(2);
    expect(rentalDays(at('2026-08-28'), at('2026-08-30'), 'CALENDAR_DAY')).toBe(3);
  });

  it('treats crossing midnight as a new day', () => {
    // returned 30 Aug 23:59 → 3 days; 31 Aug 00:01 → 4 days
    expect(rentalDays(at('2026-08-28'), at('2026-08-30', '23:59'), 'CALENDAR_DAY')).toBe(3);
    expect(rentalDays(at('2026-08-28'), at('2026-08-31', '00:01'), 'CALENDAR_DAY')).toBe(4);
  });

  it('supports 24-hour rolling mode', () => {
    expect(rentalDays(at('2026-08-28', '10:00'), at('2026-08-29', '09:00'), 'TWENTYFOUR_HOUR')).toBe(1);
    expect(rentalDays(at('2026-08-28', '10:00'), at('2026-08-29', '11:00'), 'TWENTYFOUR_HOUR')).toBe(2);
  });

  it('maps day counts to weekly/monthly periods', () => {
    // 8 calendar days → 2 weekly periods, 1 monthly period
    const start = at('2026-08-01');
    const end = at('2026-08-08'); // 8 days
    expect(billablePeriods(start, end, 'WEEKLY', 'CALENDAR_DAY')).toBe(2);
    expect(billablePeriods(start, end, 'MONTHLY', 'CALENDAR_DAY')).toBe(1);
    expect(billablePeriods(start, end, 'DAILY', 'CALENDAR_DAY')).toBe(8);
  });
});
