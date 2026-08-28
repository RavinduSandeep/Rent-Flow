// Money is stored as plain numbers (major currency units). Helpers keep formatting
// consistent and rounding predictable.

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount: number, currency = 'Rs.'): string {
  const v = round2(amount || 0);
  return `${currency} ${v.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// Mask an ID number for display: keep the last 4 characters (§10).
export function maskId(value: string): string {
  if (!value) return '';
  const v = value.trim();
  if (v.length <= 4) return v;
  return '*'.repeat(Math.max(4, v.length - 4)) + v.slice(-4);
}
