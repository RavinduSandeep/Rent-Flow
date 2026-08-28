import { db } from '@/db/database';
import type { Customer, Item } from '@/domain/types';

// Cross-language item search (§5/§14): matches English, Sinhala, alternative name,
// SKU, barcode, asset code, serial — all via the precomputed lowercased search_blob.
// Sinhala is matched as a raw Unicode substring (case-folding only affects Latin).
export async function searchItems(query: string, opts?: { activeOnly?: boolean; limit?: number }): Promise<Item[]> {
  const q = query.trim().toLowerCase();
  const activeOnly = opts?.activeOnly ?? true;
  const limit = opts?.limit ?? 25;
  const coll = db.items.filter((it) => {
    if (activeOnly && it.status !== 'ACTIVE') return false;
    if (!q) return true;
    return q.split(/\s+/).every((term) => it.search_blob.includes(term));
  });
  const rows = await coll.limit(limit).toArray();
  return rows.sort((a, b) => a.name_en.localeCompare(b.name_en));
}

// Global/customer search (§46): name, company, phone, NIC, customer number.
export async function searchCustomers(query: string, limit = 25): Promise<Customer[]> {
  const q = query.trim().toLowerCase();
  const coll = db.customers.filter((c) => {
    if (!q) return true;
    return q.split(/\s+/).every((term) => c.search_blob.includes(term));
  });
  const rows = await coll.limit(limit).toArray();
  return rows.sort((a, b) => (a.full_name || a.company_name).localeCompare(b.full_name || b.company_name));
}

export function buildCustomerSearchBlob(c: Partial<Customer>): string {
  return [
    c.full_name,
    c.company_name,
    c.primary_phone,
    c.secondary_phone,
    c.whatsapp,
    c.email,
    c.id_number,
    c.customer_no,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
