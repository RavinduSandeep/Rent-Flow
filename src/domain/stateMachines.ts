import type { AssetStatus, RentalStatus } from './types';

// ---------------------------------------------------------------------------
// Inventory / asset transitions (§8). Only these moves are legal.
// ---------------------------------------------------------------------------
const ASSET_TRANSITIONS: Record<AssetStatus, AssetStatus[]> = {
  AVAILABLE: ['RESERVED', 'RENTED', 'MAINTENANCE', 'DAMAGED', 'LOST', 'RETIRED'],
  RESERVED: ['RENTED', 'AVAILABLE'],
  RENTED: ['AVAILABLE', 'DAMAGED', 'MAINTENANCE', 'LOST'],
  MAINTENANCE: ['AVAILABLE', 'DAMAGED', 'RETIRED'],
  DAMAGED: ['MAINTENANCE', 'AVAILABLE', 'LOST', 'RETIRED'],
  LOST: ['AVAILABLE', 'RETIRED'],
  RETIRED: [],
};

export function canTransitionAsset(from: AssetStatus, to: AssetStatus): boolean {
  if (from === to) return true;
  return ASSET_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertAssetTransition(from: AssetStatus, to: AssetStatus): void {
  if (!canTransitionAsset(from, to)) {
    throw new Error(`Illegal inventory transition: ${from} → ${to}`);
  }
}

// Which counter on inventory_stock a status maps to.
export const STOCK_BUCKET: Record<
  Exclude<AssetStatus, 'RETIRED'>,
  'available' | 'reserved' | 'rented' | 'maintenance' | 'damaged' | 'lost'
> = {
  AVAILABLE: 'available',
  RESERVED: 'reserved',
  RENTED: 'rented',
  MAINTENANCE: 'maintenance',
  DAMAGED: 'damaged',
  LOST: 'lost',
};

// ---------------------------------------------------------------------------
// Rental transitions (§41).
// ---------------------------------------------------------------------------
const RENTAL_TRANSITIONS: Record<RentalStatus, RentalStatus[]> = {
  DRAFT: ['RESERVED', 'READY', 'CHECKED_OUT', 'CANCELLED'],
  RESERVED: ['READY', 'CHECKED_OUT', 'CANCELLED'],
  READY: ['CHECKED_OUT', 'CANCELLED'],
  CHECKED_OUT: ['PARTIALLY_RETURNED', 'RETURNED', 'CANCELLED'],
  PARTIALLY_RETURNED: ['PARTIALLY_RETURNED', 'RETURNED'],
  RETURNED: ['CLOSED', 'PARTIALLY_RETURNED'],
  CANCELLED: [],
  CLOSED: [],
};

export function canTransitionRental(from: RentalStatus, to: RentalStatus): boolean {
  if (from === to) return true;
  return RENTAL_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertRentalTransition(from: RentalStatus, to: RentalStatus): void {
  if (!canTransitionRental(from, to)) {
    throw new Error(`Illegal rental transition: ${from} → ${to}`);
  }
}
