import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { assertAssetTransition, STOCK_BUCKET } from '@/domain/stateMachines';
import type {
  Item,
  InventoryAsset,
  InventoryStock,
  AssetStatus,
  MovementReason,
  Condition,
} from '@/domain/types';

type StockBucket = 'available' | 'reserved' | 'rented' | 'maintenance' | 'damaged' | 'lost';

export interface MoveContext {
  rentalId?: string | null;
  customerId?: string | null;
  userId?: string | null;
  notes?: string;
}

// Build the lowercased cross-language search haystack (§14).
export function buildItemSearchBlob(
  item: Pick<Item, 'name_en' | 'name_si' | 'alternative_name' | 'sku' | 'barcode' | 'model' | 'brand'>,
  assets: Pick<InventoryAsset, 'asset_code' | 'serial_number'>[] = [],
): string {
  const parts = [
    item.name_en,
    item.name_si,
    item.alternative_name,
    item.sku,
    item.barcode,
    item.brand,
    item.model,
    ...assets.flatMap((a) => [a.asset_code, a.serial_number]),
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

async function writeMovement(params: {
  itemId: string;
  assetId: string | null;
  quantity: number;
  from: string | null;
  to: string | null;
  reason: MovementReason;
  ctx: MoveContext;
}): Promise<void> {
  await db.inventory_movements.add({
    id: uuid(),
    item_id: params.itemId,
    asset_id: params.assetId,
    quantity: params.quantity,
    from_status: params.from,
    to_status: params.to,
    reason: params.reason,
    rental_id: params.ctx.rentalId ?? null,
    customer_id: params.ctx.customerId ?? null,
    user_id: params.ctx.userId ?? null,
    notes: params.ctx.notes ?? '',
    created_at: now(),
  });
}

// Available quantity for either inventory type. Must be called for the up-to-date value
// immediately before checkout (§27, §50).
export async function availableQuantity(itemId: string): Promise<number> {
  const item = await db.items.get(itemId);
  if (!item) return 0;
  if (item.inventory_type === 'SERIALIZED') {
    return db.inventory_assets.where({ item_id: itemId, status: 'AVAILABLE' }).count();
  }
  const stock = await db.inventory_stock.get(itemId);
  return stock?.available ?? 0;
}

// Move `qty` of a BULK item between two status buckets, logging a movement.
// Assumes it runs inside a db.transaction that includes the relevant tables.
export async function moveBulk(
  itemId: string,
  from: StockBucket,
  to: StockBucket,
  qty: number,
  reason: MovementReason,
  ctx: MoveContext = {},
): Promise<void> {
  if (qty <= 0) return;
  const stock = await db.inventory_stock.get(itemId);
  if (!stock) throw new Error('Stock record missing for item');
  if (stock[from] < qty) {
    throw new Error(`Insufficient ${from} quantity (${stock[from]}) to move ${qty}`);
  }
  stock[from] -= qty;
  stock[to] += qty;
  stock.updated_at = now();
  await db.inventory_stock.put(stock);
  await writeMovement({
    itemId,
    assetId: null,
    quantity: qty,
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    reason,
    ctx,
  });
}

// Transition a SERIALIZED asset, keeping the item's stock mirror and logging a movement.
export async function moveAsset(
  assetId: string,
  to: AssetStatus,
  reason: MovementReason,
  ctx: MoveContext = {},
): Promise<void> {
  const asset = await db.inventory_assets.get(assetId);
  if (!asset) throw new Error('Asset not found');
  const from = asset.status;
  assertAssetTransition(from, to);
  asset.status = to;
  asset.current_rental_id = to === 'RENTED' || to === 'RESERVED' ? ctx.rentalId ?? asset.current_rental_id : null;
  asset.current_customer_id = to === 'RENTED' || to === 'RESERVED' ? ctx.customerId ?? asset.current_customer_id : null;
  asset.updated_at = now();
  await db.inventory_assets.put(asset);

  // keep the item stock mirror in sync so dashboards read one source
  const stock = await db.inventory_stock.get(asset.item_id);
  if (stock) {
    if (from !== 'RETIRED') stock[STOCK_BUCKET[from]] = Math.max(0, stock[STOCK_BUCKET[from]] - 1);
    if (to !== 'RETIRED') stock[STOCK_BUCKET[to]] += 1;
    stock.updated_at = now();
    await db.inventory_stock.put(stock);
  }
  await writeMovement({ itemId: asset.item_id, assetId, quantity: 1, from, to, reason, ctx });
}

// Authorized stock adjustment (§8) — the only path (besides purchase/disposal) that
// changes total owned quantity for bulk items.
export async function adjustTotal(
  itemId: string,
  delta: number,
  reason: MovementReason,
  ctx: MoveContext = {},
): Promise<void> {
  await db.transaction('rw', db.items, db.inventory_stock, db.inventory_movements, async () => {
    const item = await db.items.get(itemId);
    if (!item) throw new Error('Item not found');
    if (item.inventory_type !== 'BULK') throw new Error('Total adjustment applies to bulk items');
    const stock = (await db.inventory_stock.get(itemId))!;
    stock.total += delta;
    stock.available += delta;
    if (stock.available < 0 || stock.total < 0) throw new Error('Adjustment would make quantity negative');
    stock.updated_at = now();
    item.total_quantity = stock.total;
    item.updated_at = now();
    await db.inventory_stock.put(stock);
    await db.items.put(item);
    await writeMovement({
      itemId,
      assetId: null,
      quantity: Math.abs(delta),
      from: null,
      to: null,
      reason,
      ctx,
    });
  });
}

// Create a fresh stock row for a new bulk item.
export function newStock(itemId: string, total: number): InventoryStock {
  return {
    id: itemId,
    item_id: itemId,
    total,
    available: total,
    reserved: 0,
    rented: 0,
    maintenance: 0,
    damaged: 0,
    lost: 0,
    updated_at: now(),
  };
}

export function newAsset(itemId: string, assetCode: string, serial: string, condition: Condition): InventoryAsset {
  return {
    id: uuid(),
    item_id: itemId,
    asset_code: assetCode,
    serial_number: serial,
    status: 'AVAILABLE',
    condition,
    current_rental_id: null,
    current_customer_id: null,
    notes: '',
    created_at: now(),
    updated_at: now(),
  };
}
