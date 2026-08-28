import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { nextNumber } from './numberingService';
import { buildCustomerSearchBlob } from '@/repositories/search';
import { audit } from './auditService';
import type { Customer, CustomerType, IdType, DocumentKind, BusinessSettings } from '@/domain/types';

export interface CustomerFormData {
  customer_type: CustomerType;
  full_name: string;
  company_name: string;
  primary_phone: string;
  secondary_phone: string;
  whatsapp: string;
  email: string;
  address: string;
  billing_address: string;
  site_address: string;
  id_type: IdType;
  id_number: string;
  id_expiry: string;
  emergency_contact: string;
  notes: string;
  credit_limit: number;
}

export async function createCustomer(data: CustomerFormData, userId: string | null): Promise<Customer> {
  const settings = (await db.settings.get('settings')) as BusinessSettings;
  const customer_no = await nextNumber(settings?.prefix_customer ?? 'CUS');
  const c: Customer = {
    id: uuid(),
    customer_no,
    account_status: 'ACTIVE',
    created_at: now(),
    updated_at: now(),
    search_blob: '',
    ...data,
  };
  c.search_blob = buildCustomerSearchBlob(c);
  await db.customers.add(c);
  await audit({ userId, action: 'CUSTOMER_CREATED', entity: 'customers', recordId: c.id, newValues: { customer_no } });
  return c;
}

export async function updateCustomer(id: string, data: CustomerFormData, userId: string | null): Promise<void> {
  const existing = await db.customers.get(id);
  if (!existing) throw new Error('Customer not found');
  const merged: Customer = { ...existing, ...data, updated_at: now() };
  merged.search_blob = buildCustomerSearchBlob(merged);
  await db.customers.put(merged);
  await audit({ userId, action: 'CUSTOMER_UPDATED', entity: 'customers', recordId: id });
}

// Attach an ID/photo document (blob already saved to attachments).
export async function attachDocument(customerId: string, kind: DocumentKind, attachmentId: string, userId: string | null): Promise<void> {
  await db.customer_documents.add({ id: uuid(), customer_id: customerId, kind, attachment_id: attachmentId, created_at: now() });
  await audit({ userId, action: 'CUSTOMER_DOC_ADDED', entity: 'customer_documents', recordId: customerId, newValues: { kind } });
}
