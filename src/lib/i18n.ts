// Minimal string table so the interface is not hard-coded and a full Sinhala UI
// localization can be dropped in later (§12). English is the default locale.
import type { DocItemLanguage } from '@/domain/types';

type Dict = Record<string, string>;

const en: Dict = {
  'app.name': 'RentFlow',
  'nav.dashboard': 'Dashboard',
  'nav.rentals': 'Rentals',
  'nav.reservations': 'Reservations',
  'nav.reminders': 'Reminders',
  'nav.returns': 'Returns',
  'nav.inventory': 'Inventory',
  'nav.customers': 'Customers',
  'nav.payments': 'Payments',
  'nav.maintenance': 'Maintenance',
  'nav.calendar': 'Calendar',
  'nav.reports': 'Reports',
  'nav.documents': 'Documents',
  'nav.users': 'Users',
  'nav.settings': 'Settings',
};

export function t(key: string): string {
  return en[key] ?? key;
}

// Decide how an item name renders on documents per the settings language mode.
export function itemNameForDoc(
  names: { name_en: string; name_si: string },
  mode: DocItemLanguage,
): { primary: string; secondary?: string } {
  switch (mode) {
    case 'EN':
      return { primary: names.name_en };
    case 'SI':
      return { primary: names.name_si || names.name_en };
    case 'EN_SI':
    default:
      return { primary: names.name_en, secondary: names.name_si || undefined };
  }
}
