import Dexie, { type Table } from 'dexie';
import type {
  User,
  Category,
  Item,
  InventoryStock,
  InventoryAsset,
  InventoryMovement,
  Customer,
  CustomerDocument,
  Attachment,
  Rental,
  RentalItem,
  RentalReminder,
  RentalFollowup,
  Payment,
  SecurityDeposit,
  DepositTransaction,
  ReturnRecord,
  ReturnItem,
  MaintenanceRecord,
  DamageReport,
  BusinessSettings,
  DocumentSequence,
  AuditLog,
  AppNotification,
  Reservation,
  ReservationItem,
  ReservationChange,
} from '@/domain/types';

// The local system of record. Table stores mirror the planned PostgreSQL schema so a
// Supabase adapter can map row-for-row. Indexes are chosen for the queries the UI runs.
export class RentFlowDB extends Dexie {
  users!: Table<User, string>;
  categories!: Table<Category, string>;
  items!: Table<Item, string>;
  inventory_stock!: Table<InventoryStock, string>;
  inventory_assets!: Table<InventoryAsset, string>;
  inventory_movements!: Table<InventoryMovement, string>;
  customers!: Table<Customer, string>;
  customer_documents!: Table<CustomerDocument, string>;
  attachments!: Table<Attachment, string>;
  rentals!: Table<Rental, string>;
  rental_items!: Table<RentalItem, string>;
  rental_reminders!: Table<RentalReminder, string>;
  rental_followups!: Table<RentalFollowup, string>;
  payments!: Table<Payment, string>;
  security_deposits!: Table<SecurityDeposit, string>;
  deposit_transactions!: Table<DepositTransaction, string>;
  returns!: Table<ReturnRecord, string>;
  return_items!: Table<ReturnItem, string>;
  maintenance_records!: Table<MaintenanceRecord, string>;
  damage_reports!: Table<DamageReport, string>;
  settings!: Table<BusinessSettings, string>;
  document_sequences!: Table<DocumentSequence, string>;
  audit_logs!: Table<AuditLog, string>;
  notifications!: Table<AppNotification, string>;
  reservations!: Table<Reservation, string>;
  reservation_items!: Table<ReservationItem, string>;
  reservation_changes!: Table<ReservationChange, string>;

  constructor() {
    super('rentflow');
    this.version(1).stores({
      users: 'id, username, role, active',
      categories: 'id, active',
      // Note: search_blob is a multiEntry-free plain index; we filter with startsWith/anyOf in code.
      items: 'id, sku, category_id, inventory_type, status, barcode, qr_value',
      inventory_stock: 'id, item_id',
      inventory_assets: 'id, item_id, asset_code, serial_number, status, current_rental_id',
      inventory_movements: 'id, item_id, asset_id, rental_id, reason, created_at',
      customers: 'id, customer_no, primary_phone, id_number, account_status',
      customer_documents: 'id, customer_id, kind',
      attachments: 'id, created_at',
      rentals: 'id, rental_no, customer_id, status, expected_return_at, reminder_at, created_at',
      rental_items: 'id, rental_id, item_id, asset_id',
      rental_reminders: 'id, reminder_no, rental_id, customer_id, status, reminder_at',
      rental_followups: 'id, rental_id, reminder_id, customer_id, contacted_at, next_followup_at',
      payments: 'id, payment_no, rental_id, customer_id, kind, created_at',
      security_deposits: 'id, rental_id, customer_id, status',
      deposit_transactions: 'id, deposit_id, rental_id, type, created_at',
      returns: 'id, return_no, rental_id, customer_id, created_at',
      return_items: 'id, return_id, rental_item_id, item_id, asset_id',
      maintenance_records: 'id, maintenance_no, item_id, asset_id, status',
      damage_reports: 'id, rental_id, item_id, customer_id, created_at',
      settings: 'id',
      document_sequences: 'id, prefix',
      audit_logs: 'id, user_id, entity, record_id, created_at',
      notifications: 'id, read, created_at',
    });

    // v2 — reservations (§6–§11)
    this.version(2).stores({
      reservations: 'id, reservation_no, customer_id, status, expected_start_at, created_at',
      reservation_items: 'id, reservation_id, item_id, asset_id',
      reservation_changes: 'id, reservation_id, type, created_at',
    });
  }
}

export const db = new RentFlowDB();
