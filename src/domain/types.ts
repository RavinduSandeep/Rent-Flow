// Central domain model. Field names mirror the planned PostgreSQL schema 1:1 so the
// Dexie (local-first) store and a future Supabase adapter share the same shapes.

export type ID = string;
export type ISODateTime = string; // e.g. "2026-08-28T10:30:00.000Z"

// ---------------------------------------------------------------------------
// Users, roles, permissions
// ---------------------------------------------------------------------------
export const ROLES = [
  'ADMIN',
  'MANAGER',
  'COUNTER_STAFF',
  'STORE_KEEPER',
  'ACCOUNTANT',
  'VIEWER',
] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: ID;
  username: string;
  full_name: string;
  role: Role;
  password_hash: string; // interim local auth only — replaced by Supabase Auth in cloud phase
  password_salt: string;
  active: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Categories & items (bilingual)
// ---------------------------------------------------------------------------
export interface Category {
  id: ID;
  category_name_en: string;
  category_name_si: string;
  active: boolean;
  created_at: ISODateTime;
}

export type InventoryType = 'BULK' | 'SERIALIZED';

export type ItemStatus = 'ACTIVE' | 'ARCHIVED';

export type Condition = 'NEW' | 'GOOD' | 'FAIR' | 'POOR';

export interface Item {
  id: ID;
  sku: string; // item code, e.g. MIX-001
  name_en: string;
  name_si: string;
  alternative_name: string;
  category_id: ID | null;
  description: string;
  inventory_type: InventoryType;
  brand: string;
  model: string;
  barcode: string;
  qr_value: string; // stable payload encoded in the item/asset QR

  // pricing
  purchase_price: number;
  replacement_value: number;
  security_deposit: number;
  hourly_rate: number;
  daily_rate: number;
  weekly_rate: number;
  monthly_rate: number;

  // bulk-only quantity counters (serialized items derive counts from assets)
  total_quantity: number;
  min_available: number;

  storage_location: string;
  condition: Condition;
  photos: string[]; // attachment ids
  notes: string;
  status: ItemStatus;

  // precomputed lowercased haystack: en + si + alt + sku + barcode (+asset/serials appended on save)
  search_blob: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

// Bulk stock counters (one row per bulk item). Invariant:
// total = available + reserved + rented + maintenance + damaged + lost
export interface InventoryStock {
  id: ID; // == item_id
  item_id: ID;
  total: number;
  available: number;
  reserved: number;
  rented: number;
  maintenance: number;
  damaged: number;
  lost: number;
  updated_at: ISODateTime;
}

export type AssetStatus =
  | 'AVAILABLE'
  | 'RESERVED'
  | 'RENTED'
  | 'MAINTENANCE'
  | 'DAMAGED'
  | 'LOST'
  | 'RETIRED';

export interface InventoryAsset {
  id: ID;
  item_id: ID;
  asset_code: string; // e.g. GEN-000023
  serial_number: string;
  status: AssetStatus;
  condition: Condition;
  current_rental_id: ID | null;
  current_customer_id: ID | null;
  notes: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

// Every inventory change writes one movement — no silent numeric edits (§40).
export type MovementReason =
  | 'PURCHASE'
  | 'NEW_STOCK'
  | 'DISPOSAL'
  | 'WRITE_OFF'
  | 'LOSS'
  | 'ADJUSTMENT'
  | 'CHECKOUT'
  | 'RETURN'
  | 'RESERVE'
  | 'RELEASE_RESERVATION'
  | 'TO_MAINTENANCE'
  | 'FROM_MAINTENANCE'
  | 'TO_DAMAGED'
  | 'SWAP';

export interface InventoryMovement {
  id: ID;
  item_id: ID;
  asset_id: ID | null;
  quantity: number;
  from_status: string | null;
  to_status: string | null;
  reason: MovementReason;
  rental_id: ID | null;
  customer_id: ID | null;
  user_id: ID | null;
  notes: string;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------
export type CustomerType = 'INDIVIDUAL' | 'COMPANY';
export type IdType = 'NIC' | 'PASSPORT' | 'DRIVING_LICENCE' | 'OTHER';
export type AccountStatus = 'ACTIVE' | 'BLOCKED' | 'INACTIVE';

export interface Customer {
  id: ID;
  customer_no: string; // CUS-000001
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
  id_expiry: string; // date
  emergency_contact: string;
  notes: string;
  account_status: AccountStatus;
  credit_limit: number;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  search_blob: string; // name + company + phone + id_number + customer_no (lowercased)
}

export type DocumentKind = 'ID_FRONT' | 'ID_BACK' | 'CUSTOMER_PHOTO' | 'OTHER';

export interface CustomerDocument {
  id: ID;
  customer_id: ID;
  kind: DocumentKind;
  attachment_id: ID; // -> attachments (blob kept private in IndexedDB)
  created_at: ISODateTime;
}

// Binary blobs (ID scans, damage/return photos) — never exposed via a public URL.
export interface Attachment {
  id: ID;
  blob: Blob;
  mime: string;
  label: string;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Rentals
// ---------------------------------------------------------------------------
export type RentalStatus =
  | 'DRAFT'
  | 'RESERVED'
  | 'READY'
  | 'CHECKED_OUT'
  | 'PARTIALLY_RETURNED'
  | 'RETURNED'
  | 'CANCELLED'
  | 'CLOSED';

export type RateType = 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface Rental {
  id: ID;
  rental_no: string; // RNT-000001
  customer_id: ID;
  status: RentalStatus;
  start_at: ISODateTime;
  expected_return_at: ISODateTime;
  reminder_at: ISODateTime;
  actual_closed_at: ISODateTime | null;

  // money summary (denormalized for quick reads; source of truth is lines + payments)
  subtotal: number;
  discount: number;
  additional_charges: number;
  tax: number;
  total: number;
  deposit_total: number;

  notes: string;
  created_by: ID | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
  search_blob: string;
}

export interface RentalItem {
  id: ID;
  rental_id: ID;
  item_id: ID;
  // snapshot of names so historic documents are stable even if the item is later edited
  name_en: string;
  name_si: string;
  asset_id: ID | null; // for serialized lines
  quantity: number;
  returned_quantity: number;
  rate_type: RateType;
  unit_rate: number;
  duration_units: number; // e.g. number of days
  discount: number;
  deposit_each: number;
  line_total: number;
  condition_out: Condition;
  accessories: string;
  notes: string;
  // Per-line audit: items may be added to the same rental at different times (§5).
  line_started_at: ISODateTime; // when this line's rental clock starts
  added_at: ISODateTime;
  added_by: ID | null;
  fully_returned_at: ISODateTime | null; // when the last unit of this line came back
}

// ---------------------------------------------------------------------------
// Reminders & follow-ups
// ---------------------------------------------------------------------------
export type ReminderType =
  | 'RETURN_REMINDER'
  | 'OVERDUE_FOLLOWUP'
  | 'PAYMENT_REMINDER'
  | 'CUSTOM_FOLLOWUP';

export type ReminderStatus =
  | 'UPCOMING'
  | 'ACTIVE'
  | 'CONTACTED'
  | 'SNOOZED'
  | 'RESOLVED'
  | 'CANCELLED';

export interface RentalReminder {
  id: ID;
  reminder_no: string; // REM-000001
  rental_id: ID;
  customer_id: ID;
  reminder_type: ReminderType;
  reminder_at: ISODateTime;
  original_reminder_at: ISODateTime;
  status: ReminderStatus;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  message: string;
  assigned_to: ID | null;
  triggered_at: ISODateTime | null;
  contacted_at: ISODateTime | null;
  snoozed_until: ISODateTime | null;
  resolved_at: ISODateTime | null;
  resolved_reason: string;
  created_by: ID | null;
  updated_by: ID | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export type ContactMethod = 'PHONE_CALL' | 'WHATSAPP' | 'SMS' | 'EMAIL' | 'IN_PERSON' | 'OTHER';

export interface RentalFollowup {
  id: ID;
  rental_id: ID;
  reminder_id: ID | null;
  customer_id: ID;
  contact_method: ContactMethod;
  contacted_at: ISODateTime;
  contacted_by: ID | null;
  outcome: string;
  notes: string;
  next_followup_at: ISODateTime | null;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Payments, deposits, invoices
// ---------------------------------------------------------------------------
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER';
export type PaymentKind = 'ADVANCE' | 'SETTLEMENT' | 'REFUND';

export interface Payment {
  id: ID;
  payment_no: string; // PAY-000001
  rental_id: ID;
  customer_id: ID;
  kind: PaymentKind;
  amount: number; // positive; kind=REFUND represents money out
  method: PaymentMethod;
  reference: string;
  user_id: ID | null;
  notes: string;
  created_at: ISODateTime;
}

export type DepositStatus = 'HELD' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'FORFEITED' | 'APPLIED';

export interface SecurityDeposit {
  id: ID;
  rental_id: ID;
  customer_id: ID;
  amount_held: number;
  status: DepositStatus;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export type DepositTxnType =
  | 'HOLD'
  | 'REFUND'
  | 'PARTIAL_REFUND'
  | 'DEDUCT_DAMAGE'
  | 'DEDUCT_LOSS'
  | 'APPLY_TO_BALANCE'
  | 'FORFEIT';

export interface DepositTransaction {
  id: ID;
  deposit_id: ID;
  rental_id: ID;
  type: DepositTxnType;
  amount: number;
  reason: string;
  user_id: ID | null;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Returns, damage, maintenance
// ---------------------------------------------------------------------------
export type ReturnCondition = 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE' | 'MAINTENANCE_REQUIRED' | 'LOST' | 'MISSING';

export interface ReturnRecord {
  id: ID;
  return_no: string; // RET-000001
  rental_id: ID;
  customer_id: ID;
  user_id: ID | null;
  notes: string;
  // Actual return can differ from when it was entered into the system (§16).
  actual_return_at: ISODateTime;
  recorded_at: ISODateTime;
  recorded_by: ID | null;
  created_at: ISODateTime;
}

export interface ReturnItem {
  id: ID;
  return_id: ID;
  rental_item_id: ID;
  item_id: ID;
  asset_id: ID | null;
  quantity: number;
  condition: ReturnCondition;
  damage_note: string;
  photo_attachment_ids: string[];
  returned_at: ISODateTime; // actual return date for this quantity (drives billing, §19)
  rental_days_charged: number; // calendar/period days this returned quantity is billed for
  line_charge: number; // rental charge for this returned quantity
  damage_charge: number;
  created_at: ISODateTime;
}

export type MaintenanceStatus = 'REPORTED' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface MaintenanceRecord {
  id: ID;
  maintenance_no: string; // MNT-000001
  item_id: ID;
  asset_id: ID | null;
  problem: string;
  status: MaintenanceStatus;
  technician: string;
  parts_cost: number;
  labor_cost: number;
  notes: string;
  started_at: ISODateTime | null;
  completed_at: ISODateTime | null;
  created_at: ISODateTime;
}

export interface DamageReport {
  id: ID;
  rental_id: ID;
  item_id: ID;
  asset_id: ID | null;
  customer_id: ID;
  description: string;
  photo_attachment_ids: string[];
  estimated_charge: number;
  final_charge: number;
  user_id: ID | null;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Settings, sequences, audit
// ---------------------------------------------------------------------------
export type DocItemLanguage = 'EN' | 'SI' | 'EN_SI';
export type ReminderDefaultOffset = 'SAME_DAY' | 'ONE_DAY_BEFORE' | 'ONE_DAY_AFTER';
// How a rental day is counted for DAILY-mode billing (§17/§18).
export type RentalDayMode = 'CALENDAR_DAY' | 'TWENTYFOUR_HOUR' | 'HOURLY';
export type AdvanceType = 'FIXED' | 'PERCENT';

export interface BusinessSettings {
  id: ID; // singleton "settings"
  company_name: string;
  logo_data_url: string;
  address: string;
  phone: string;
  email: string;
  registration_no: string;
  tax_no: string;
  currency: string; // e.g. "Rs."
  timezone: string;
  prefix_customer: string;
  prefix_rental: string;
  prefix_invoice: string;
  prefix_payment: string;
  prefix_return: string;
  prefix_maintenance: string;
  prefix_asset: string;
  prefix_reminder: string;
  reminder_default_offset: ReminderDefaultOffset;
  reminder_default_time: string; // "09:00"
  default_rental_days: number;
  grace_period_days: number;
  late_fee_per_day: number;
  tax_percent: number;
  document_item_language: DocItemLanguage;
  terms: string;
  document_footer: string;
  date_format: string;
  // Billing (§17/§18)
  rental_day_mode: RentalDayMode;
  // Reservation advance policy (§8)
  reservation_require_advance: boolean;
  reservation_advance_type: AdvanceType;
  reservation_advance_value: number; // fixed amount or percent depending on type
  // Document terminology (§12/§14)
  issue_document_title: string; // e.g. "Rental Issue Document"
  final_invoice_title: string; // e.g. "Final Invoice"
  issue_terms: string; // detailed terms & conditions printed on the issue document (Sinhala)
  updated_at: ISODateTime;
}

export interface DocumentSequence {
  id: ID; // == prefix key, e.g. "RNT"
  prefix: string;
  next_value: number;
  padding: number;
}

export interface AuditLog {
  id: ID;
  user_id: ID | null;
  action: string;
  entity: string;
  record_id: ID | null;
  old_values: unknown;
  new_values: unknown;
  reason: string;
  created_at: ISODateTime;
}

export interface AppNotification {
  id: ID;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: ISODateTime;
}

// ---------------------------------------------------------------------------
// Reservations (§6–§11)
// ---------------------------------------------------------------------------
export type ReservationStatus =
  | 'DRAFT'
  | 'AWAITING_ADVANCE'
  | 'CONFIRMED'
  | 'READY_FOR_RENTAL'
  | 'CONVERTED_TO_RENTAL'
  | 'CANCELLED'
  | 'EXPIRED';

export interface Reservation {
  id: ID;
  reservation_no: string; // RES-000001
  customer_id: ID;
  status: ReservationStatus;
  created_at: ISODateTime;
  expected_start_at: ISODateTime;
  expected_return_at: ISODateTime;
  reminder_at: ISODateTime;
  estimated_value: number;
  required_advance: number;
  advance_paid: number;
  deposit_estimate: number;
  locked: boolean; // financially locked once advance received (§9)
  converted_rental_id: ID | null;
  notes: string;
  created_by: ID | null;
  updated_by: ID | null;
  updated_at: ISODateTime;
  search_blob: string;
}

export interface ReservationItem {
  id: ID;
  reservation_id: ID;
  item_id: ID;
  name_en: string;
  name_si: string;
  asset_id: ID | null;
  quantity: number;
  rate_type: RateType;
  unit_rate: number;
  duration_units: number;
  deposit_each: number;
  line_total: number;
  notes: string;
}

export type ReservationChangeType =
  | 'CREATED'
  | 'ADVANCE_RECORDED'
  | 'DATE_CHANGED'
  | 'ITEMS_CHANGED'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'CONVERTED'
  | 'REFUND';

export interface ReservationChange {
  id: ID;
  reservation_id: ID;
  type: ReservationChangeType;
  old_values: unknown;
  new_values: unknown;
  reason: string;
  user_id: ID | null;
  created_at: ISODateTime;
}
