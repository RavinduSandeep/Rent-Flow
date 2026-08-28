import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { buildItemSearchBlob, newStock, newAsset } from './inventoryService';
import { nextNumber } from './numberingService';
import { audit } from './auditService';
import type { Item, InventoryType, Condition } from '@/domain/types';

export interface ItemFormData {
  sku: string;
  name_en: string;
  name_si: string;
  alternative_name: string;
  category_id: string | null;
  description: string;
  inventory_type: InventoryType;
  brand: string;
  model: string;
  barcode: string;
  purchase_price: number;
  replacement_value: number;
  security_deposit: number;
  hourly_rate: number;
  daily_rate: number;
  weekly_rate: number;
  monthly_rate: number;
  total_quantity: number; // bulk only
  min_available: number;
  storage_location: string;
  condition: Condition;
  notes: string;
}

export async function createItem(data: ItemFormData, userId: string | null): Promise<Item> {
  const id = uuid();
  const item: Item = {
    id,
    sku: data.sku,
    name_en: data.name_en,
    name_si: data.name_si,
    alternative_name: data.alternative_name,
    category_id: data.category_id,
    description: data.description,
    inventory_type: data.inventory_type,
    brand: data.brand,
    model: data.model,
    barcode: data.barcode,
    qr_value: `ITEM:${data.sku || id}`,
    purchase_price: data.purchase_price,
    replacement_value: data.replacement_value,
    security_deposit: data.security_deposit,
    hourly_rate: data.hourly_rate,
    daily_rate: data.daily_rate,
    weekly_rate: data.weekly_rate,
    monthly_rate: data.monthly_rate,
    total_quantity: data.inventory_type === 'BULK' ? data.total_quantity : 0,
    min_available: data.min_available,
    storage_location: data.storage_location,
    condition: data.condition,
    photos: [],
    notes: data.notes,
    status: 'ACTIVE',
    search_blob: '',
    created_at: now(),
    updated_at: now(),
  };
  item.search_blob = buildItemSearchBlob(item);
  await db.transaction('rw', db.items, db.inventory_stock, async () => {
    await db.items.add(item);
    if (data.inventory_type === 'BULK') {
      await db.inventory_stock.add(newStock(id, data.total_quantity));
    } else {
      await db.inventory_stock.add(newStock(id, 0)); // serialized counts derive from assets
    }
  });
  await audit({ userId, action: 'ITEM_CREATED', entity: 'items', recordId: id, newValues: { sku: item.sku } });
  return item;
}

export async function updateItem(id: string, data: ItemFormData, userId: string | null): Promise<void> {
  const item = await db.items.get(id);
  if (!item) throw new Error('Item not found');
  const assets = item.inventory_type === 'SERIALIZED' ? await db.inventory_assets.where('item_id').equals(id).toArray() : [];
  const merged: Item = {
    ...item,
    sku: data.sku,
    name_en: data.name_en,
    name_si: data.name_si,
    alternative_name: data.alternative_name,
    category_id: data.category_id,
    description: data.description,
    brand: data.brand,
    model: data.model,
    barcode: data.barcode,
    purchase_price: data.purchase_price,
    replacement_value: data.replacement_value,
    security_deposit: data.security_deposit,
    hourly_rate: data.hourly_rate,
    daily_rate: data.daily_rate,
    weekly_rate: data.weekly_rate,
    monthly_rate: data.monthly_rate,
    min_available: data.min_available,
    storage_location: data.storage_location,
    condition: data.condition,
    notes: data.notes,
    updated_at: now(),
  };
  merged.search_blob = buildItemSearchBlob(merged, assets);
  await db.items.put(merged);
  await audit({ userId, action: 'ITEM_UPDATED', entity: 'items', recordId: id });
}

export async function archiveItem(id: string, userId: string | null): Promise<void> {
  // Never hard-delete items with rental history (§7) — archive instead.
  await db.items.update(id, { status: 'ARCHIVED', updated_at: now() });
  await audit({ userId, action: 'ITEM_ARCHIVED', entity: 'items', recordId: id });
}

// Add a serialized unit and keep the item search blob / stock mirror in sync.
export async function addAsset(itemId: string, serial: string, condition: Condition, userId: string | null): Promise<void> {
  const item = await db.items.get(itemId);
  if (!item || item.inventory_type !== 'SERIALIZED') throw new Error('Not a serialized item');
  const assetCode = await nextNumber('AST');
  const asset = newAsset(itemId, assetCode, serial, condition);
  await db.transaction('rw', db.inventory_assets, db.inventory_stock, db.items, async () => {
    await db.inventory_assets.add(asset);
    const stock = (await db.inventory_stock.get(itemId))!;
    stock.total += 1;
    stock.available += 1;
    stock.updated_at = now();
    await db.inventory_stock.put(stock);
    const all = await db.inventory_assets.where('item_id').equals(itemId).toArray();
    item.total_quantity = stock.total;
    item.search_blob = buildItemSearchBlob(item, all);
    item.updated_at = now();
    await db.items.put(item);
  });
  await audit({ userId, action: 'ASSET_ADDED', entity: 'inventory_assets', recordId: asset.id, newValues: { assetCode } });
}
