import type { Role } from './types';

// Capability flags — a role either has a capability or it does not.
export const CAPABILITIES = [
  'dashboard.view',
  'inventory.view',
  'inventory.manage',
  'inventory.adjust',
  'customers.view',
  'customers.manage',
  'customers.viewId', // view unmasked / open ID document images
  'rentals.view',
  'rentals.create',
  'rentals.checkout',
  'reservations.manage',
  'reminders.view',
  'reminders.manage',
  'returns.process',
  'payments.view',
  'payments.manage',
  'deposits.manage',
  'maintenance.manage',
  'reports.view',
  'documents.view',
  'settings.manage',
  'users.manage',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

const ALL: Capability[] = [...CAPABILITIES];

export const ROLE_CAPABILITIES: Record<Role, Capability[]> = {
  ADMIN: ALL,
  MANAGER: [
    'dashboard.view',
    'inventory.view',
    'inventory.manage',
    'inventory.adjust',
    'customers.view',
    'customers.manage',
    'customers.viewId',
    'rentals.view',
    'rentals.create',
    'rentals.checkout',
    'reservations.manage',
    'reminders.view',
    'reminders.manage',
    'returns.process',
    'payments.view',
    'payments.manage',
    'deposits.manage',
    'maintenance.manage',
    'reports.view',
    'documents.view',
  ],
  COUNTER_STAFF: [
    'dashboard.view',
    'inventory.view',
    'customers.view',
    'customers.manage',
    'customers.viewId',
    'rentals.view',
    'rentals.create',
    'rentals.checkout',
    'reminders.view',
    'reminders.manage',
    'payments.view',
    'payments.manage',
    'documents.view',
  ],
  STORE_KEEPER: [
    'dashboard.view',
    'inventory.view',
    'inventory.manage',
    'rentals.view',
    'rentals.checkout',
    'returns.process',
    'maintenance.manage',
    'reminders.view',
    'documents.view',
  ],
  ACCOUNTANT: [
    'dashboard.view',
    'customers.view',
    'rentals.view',
    'payments.view',
    'payments.manage',
    'deposits.manage',
    'reports.view',
    'documents.view',
  ],
  VIEWER: [
    'dashboard.view',
    'inventory.view',
    'customers.view',
    'rentals.view',
    'reminders.view',
    'reports.view',
    'documents.view',
  ],
};

export function can(role: Role | undefined, cap: Capability): boolean {
  if (!role) return false;
  return ROLE_CAPABILITIES[role]?.includes(cap) ?? false;
}
