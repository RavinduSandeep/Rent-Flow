import { db } from './database';
import { uuid, now } from '@/lib/ids';
import { hashPassword, randomSalt } from '@/lib/hash';
import { buildItemSearchBlob, newStock, newAsset } from '@/services/inventoryService';
import { buildCustomerSearchBlob } from '@/repositories/search';
import type { BusinessSettings, Category, Item, User } from '@/domain/types';

const PREFIXES = ['CUS', 'RNT', 'INV', 'PAY', 'RET', 'MNT', 'AST', 'REM', 'RES'];

// Detailed rental terms & conditions printed on the issue document (§ user request).
export const DEFAULT_ISSUE_TERMS = `කුලී ගිවිසුමේ කොන්දේසි

1. උපකරණ ආරක්ෂාව — කුලියට ලබාගත් සියලුම උපකරණ නිසි ආරක්ෂාවෙන්, නිවැරදි භාවිතයට අනුව සහ හානි නොවන පරිදි භාවිතා කිරීම පාරිභෝගිකයාගේ වගකීම වේ.

2. පිරිසිදුභාවය — උපකරණ ලබාගත් අවස්ථාවේ තිබූ තත්ත්වයට හැකි තරම් සමානව, අධික මඩ, කොන්ක්‍රීට්, තෙල් හෝ වෙනත් අපද්‍රව්‍ය ඉවත් කර පිරිසිදු තත්ත්වයෙන් ආපසු භාරදිය යුතුය. අවශ්‍ය නම් පිරිසිදු කිරීම සඳහා අමතර ගාස්තුවක් අය කළ හැක.

3. නැතිවීම / අස්ථානගත වීම — කුලියට ලබාගත් උපකරණයක් හෝ එහි කොටසක් නැතිවී, අස්ථානගත වී හෝ ආපසු භාර නොදුන්නේ නම්, එම උපකරණයේ සම්පූර්ණ වර්තමාන ප්‍රතිස්ථාපන වටිනාකම පාරිභෝගිකයා විසින් ගෙවිය යුතුය.

4. හානි සිදුවීම — සාමාන්‍ය භාවිතයෙන් ඇතිවන සාධාරණ ක්ෂයවීම හැර, වැරදි භාවිතය, නොසැලකිල්ල, අනතුරක් හෝ වෙනත් හේතුවකින් සිදුවන හානි සඳහා අලුත්වැඩියා ගාස්තු, අමතර කොටස් ගාස්තු හෝ අවශ්‍ය නම් සම්පූර්ණ ප්‍රතිස්ථාපන වටිනාකම පාරිභෝගිකයාගෙන් අය කළ හැක.

5. කුලී දින ගණනය — එක් දිනක කුලී කාලය එම දින රාත්‍රී 11:59 දක්වා ලෙස සලකනු ලැබේ. රාත්‍රී 12:00 පසු උපකරණ භාරදීම සිදුවන්නේ නම්, ඊළඟ දිනට අදාළ අමතර සම්පූර්ණ දින කුලී ගාස්තුව අය කළ හැක.

6. ප්‍රමාද වූ ආපසු භාරදීම — එකඟ වූ දිනයේ උපකරණ ආපසු භාර නොදුන්නේ නම්, උපකරණ සැබවින්ම ආපසු භාරදෙන දිනය දක්වා අදාළ කුලී ගාස්තු සහ අනෙකුත් අදාළ ගාස්තු ගෙවීමට පාරිභෝගිකයා බැඳී සිටී.

7. අන් අයෙකුට ලබාදීම — සමාගමේ අවසරයකින් තොරව කුලියට ලබාගත් උපකරණ වෙනත් පුද්ගලයෙකුට හෝ තෙවන පාර්ශ්වයකට නැවත කුලියට දීම, පැවරීම හෝ භාරදීම නොකළ යුතුය.

8. උපකරණ පරීක්ෂාව — උපකරණ ලබාගන්නා අවස්ථාවේ එහි තත්ත්වය පරීක්ෂා කර භාරගත් බව පාරිභෝගිකයා පිළිගනී. ආපසු භාරදීමේදී සමාගම විසින් උපකරණයේ තත්ත්වය නැවත පරීක්ෂා කරනු ලැබේ.

9. අත්තිකාරම් / තැන්පතු මුදල් — ගෙවා ඇති තැන්පතු මුදල අවශ්‍ය අවස්ථාවලදී හානි, අස්ථානගත උපකරණ, පිරිසිදු කිරීමේ ගාස්තු, ප්‍රමාද ගාස්තු හෝ ගෙවීමට ඇති අනෙකුත් මුදල් සඳහා යොදාගත හැක. එයින් පසුව ඉතිරි වන මුදලක් තිබේ නම් එය පාරිභෝගිකයාට ආපසු ලබාදිය හැක.

10. සම්පූර්ණ වගකීම — උපකරණ පාරිභෝගිකයාට භාරදුන් අවස්ථාවේ සිට සමාගමට නැවත නිසි ලෙස භාරදෙන තෙක් එහි ආරක්ෂාව සහ නිසි භාවිතය පිළිබඳ වගකීම පාරිභෝගිකයා සතු වේ.

මෙම ගිවිසුමේ සඳහන් කොන්දේසි කියවා, තේරුම්ගෙන සහ පිළිගෙන උපකරණ භාරගත් බව පාරිභෝගිකයාගේ අත්සන මඟින් තහවුරු කරයි.`;

function defaultSettings(): BusinessSettings {
  return {
    id: 'settings',
    company_name: 'Lanka Construction Rentals',
    logo_data_url: '',
    address: 'No. 45, Galle Road, Colombo 03, Sri Lanka',
    phone: '+94 11 234 5678',
    email: 'rentals@example.lk',
    registration_no: 'PV 00123456',
    tax_no: '',
    currency: 'Rs.',
    timezone: 'Asia/Colombo',
    prefix_customer: 'CUS',
    prefix_rental: 'RNT',
    prefix_invoice: 'INV',
    prefix_payment: 'PAY',
    prefix_return: 'RET',
    prefix_maintenance: 'MNT',
    prefix_asset: 'AST',
    prefix_reminder: 'REM',
    reminder_default_offset: 'SAME_DAY',
    reminder_default_time: '09:00',
    default_rental_days: 2,
    grace_period_days: 0,
    late_fee_per_day: 0,
    tax_percent: 0,
    document_item_language: 'EN_SI',
    terms: 'Equipment must be returned in the condition issued. Customer is liable for loss or damage.',
    document_footer: 'Thank you for your business.',
    date_format: 'dd MMM yyyy',
    rental_day_mode: 'CALENDAR_DAY',
    reservation_require_advance: true,
    reservation_advance_type: 'PERCENT',
    reservation_advance_value: 20,
    issue_document_title: 'Rental Issue Document',
    final_invoice_title: 'Final Invoice',
    issue_terms: DEFAULT_ISSUE_TERMS,
    updated_at: now(),
  };
}

async function makeUser(username: string, fullName: string, role: User['role'], password: string): Promise<User> {
  const salt = randomSalt();
  const hash = await hashPassword(password, salt);
  return {
    id: uuid(),
    username,
    full_name: fullName,
    role,
    password_hash: hash,
    password_salt: salt,
    active: true,
    created_at: now(),
    updated_at: now(),
  };
}

// Forward-compatibility for databases seeded by an earlier version: fill any settings
// fields / document sequences added later so existing local data keeps working.
export async function ensureUpToDate(): Promise<void> {
  const existing = await db.settings.get('settings');
  if (existing) {
    const defaults = defaultSettings();
    const merged = { ...defaults, ...existing } as BusinessSettings;
    // preserve keys that legitimately exist but keep new defaults where undefined
    let changed = false;
    for (const k of Object.keys(defaults) as (keyof BusinessSettings)[]) {
      if (existing[k] === undefined) { (merged as unknown as Record<string, unknown>)[k] = defaults[k]; changed = true; }
    }
    if (changed) await db.settings.put(merged);
  }
  // ensure every prefix sequence exists
  for (const p of PREFIXES) {
    if (!(await db.document_sequences.get(p))) {
      await db.document_sequences.put({ id: p, prefix: p, next_value: 1, padding: 6 });
    }
  }

  // Backfill per-line timestamps on rental_items created before they existed, so
  // billing (which parses these dates) never receives undefined.
  const staleLines = await db.rental_items.filter((ri) => !ri.line_started_at).toArray();
  if (staleLines.length) {
    const rentalStart = new Map<string, string>();
    for (const ri of staleLines) {
      if (!rentalStart.has(ri.rental_id)) {
        const rental = await db.rentals.get(ri.rental_id);
        rentalStart.set(ri.rental_id, rental?.start_at ?? rental?.created_at ?? now());
      }
      const start = rentalStart.get(ri.rental_id)!;
      await db.rental_items.update(ri.id, {
        line_started_at: start,
        added_at: ri.added_at ?? start,
        added_by: ri.added_by ?? null,
        fully_returned_at: ri.fully_returned_at ?? null,
      });
    }
  }

  // Backfill return_items created before they carried an actual return date + charge fields.
  const staleReturns = await db.return_items.filter((r) => !r.returned_at).toArray();
  for (const r of staleReturns) {
    await db.return_items.update(r.id, {
      returned_at: r.returned_at ?? r.created_at,
      rental_days_charged: r.rental_days_charged ?? 0,
      line_charge: r.line_charge ?? 0,
      damage_charge: r.damage_charge ?? 0,
    });
  }
}

// Seeds a fresh (empty) database with baseline config + a bilingual demo catalog.
// Idempotent: does nothing if settings already exist (but still applies migrations).
export async function seedIfEmpty(): Promise<void> {
  const existing = await db.settings.get('settings');
  if (existing) {
    await ensureUpToDate();
    return;
  }

  await db.settings.put(defaultSettings());

  await db.document_sequences.bulkPut(
    PREFIXES.map((p) => ({ id: p, prefix: p, next_value: 1, padding: 6 })),
  );

  // Users — interim local auth. Change passwords after first login (see README).
  await db.users.bulkPut([
    await makeUser('admin', 'System Administrator', 'ADMIN', 'admin123'),
    await makeUser('manager', 'Branch Manager', 'MANAGER', 'manager123'),
    await makeUser('counter', 'Counter Staff', 'COUNTER_STAFF', 'counter123'),
    await makeUser('store', 'Store Keeper', 'STORE_KEEPER', 'store123'),
  ]);

  const cats: Category[] = [
    { id: uuid(), category_name_en: 'Concrete Equipment', category_name_si: 'කොන්ක්‍රීට් උපකරණ', active: true, created_at: now() },
    { id: uuid(), category_name_en: 'Power Tools', category_name_si: 'විදුලි මෙවලම්', active: true, created_at: now() },
    { id: uuid(), category_name_en: 'Access Equipment', category_name_si: 'ප්‍රවේශ උපකරණ', active: true, created_at: now() },
    { id: uuid(), category_name_en: 'Power & Water', category_name_si: 'බලය හා ජලය', active: true, created_at: now() },
  ];
  await db.categories.bulkPut(cats);
  const [concreteCat, powerToolsCat, accessCat, powerWaterCat] = cats;

  function bulkItem(partial: Partial<Item> & { sku: string; name_en: string; name_si: string; total: number }): Item {
    const base: Item = {
      id: uuid(),
      sku: partial.sku,
      name_en: partial.name_en,
      name_si: partial.name_si,
      alternative_name: partial.alternative_name ?? '',
      category_id: partial.category_id ?? null,
      description: partial.description ?? '',
      inventory_type: 'BULK',
      brand: partial.brand ?? '',
      model: partial.model ?? '',
      barcode: partial.barcode ?? '',
      qr_value: `ITEM:${partial.sku}`,
      purchase_price: partial.purchase_price ?? 0,
      replacement_value: partial.replacement_value ?? 0,
      security_deposit: partial.security_deposit ?? 0,
      hourly_rate: partial.hourly_rate ?? 0,
      daily_rate: partial.daily_rate ?? 0,
      weekly_rate: partial.weekly_rate ?? 0,
      monthly_rate: partial.monthly_rate ?? 0,
      total_quantity: partial.total,
      min_available: partial.min_available ?? 0,
      storage_location: partial.storage_location ?? 'Main Store',
      condition: 'GOOD',
      photos: [],
      notes: '',
      status: 'ACTIVE',
      search_blob: '',
      created_at: now(),
      updated_at: now(),
    };
    base.search_blob = buildItemSearchBlob(base);
    return base;
  }

  const mixer = bulkItem({
    sku: 'MIX-001',
    name_en: 'Concrete Mixer',
    name_si: 'කොන්ක්‍රීට් මික්සර්',
    alternative_name: 'Mixer',
    category_id: concreteCat.id,
    brand: 'Honda',
    total: 5,
    daily_rate: 2500,
    weekly_rate: 14000,
    security_deposit: 10000,
    replacement_value: 120000,
    barcode: '4001',
  });
  const mold = bulkItem({
    sku: 'MLD-001',
    name_en: 'Concrete Mold',
    name_si: 'කොන්ක්‍රීට් අච්චුව',
    alternative_name: 'Mould',
    category_id: concreteCat.id,
    total: 100,
    daily_rate: 150,
    weekly_rate: 800,
    security_deposit: 500,
    replacement_value: 3500,
    barcode: '4002',
  });
  const scaffold = bulkItem({
    sku: 'SCF-001',
    name_en: 'Scaffolding Frame',
    name_si: 'පිගොර රාමුව',
    alternative_name: 'Scaffold',
    category_id: accessCat.id,
    total: 60,
    daily_rate: 300,
    weekly_rate: 1600,
    security_deposit: 1000,
    replacement_value: 8000,
  });
  const grinder = bulkItem({
    sku: 'GRN-001',
    name_en: 'Angle Grinder',
    name_si: 'ඇන්ගල් ග්‍රයින්ඩර්',
    alternative_name: 'Grinder',
    category_id: powerToolsCat.id,
    brand: 'Bosch',
    total: 8,
    daily_rate: 600,
    security_deposit: 2000,
    replacement_value: 15000,
  });
  await db.items.bulkPut([mixer, mold, scaffold, grinder]);
  await db.inventory_stock.bulkPut([
    newStock(mixer.id, mixer.total_quantity),
    newStock(mold.id, mold.total_quantity),
    newStock(scaffold.id, scaffold.total_quantity),
    newStock(grinder.id, grinder.total_quantity),
  ]);

  // Serialized item: generators, each individually tracked (§6).
  const generator: Item = {
    ...bulkItem({
      sku: 'GEN-001',
      name_en: 'Diesel Generator',
      name_si: 'ඩීසල් ජනකය',
      alternative_name: 'Genset',
      category_id: powerWaterCat.id,
      brand: 'Honda',
      total: 3,
      daily_rate: 4500,
      weekly_rate: 26000,
      security_deposit: 25000,
      replacement_value: 350000,
    }),
    inventory_type: 'SERIALIZED',
    qr_value: 'ITEM:GEN-001',
  };
  const genAssets = [
    newAsset(generator.id, 'GEN-000001', 'HND-SN-1001', 'GOOD'),
    newAsset(generator.id, 'GEN-000002', 'HND-SN-1002', 'GOOD'),
    newAsset(generator.id, 'GEN-000003', 'HND-SN-1003', 'GOOD'),
  ];
  generator.search_blob = buildItemSearchBlob(generator, genAssets);
  await db.items.put(generator);
  await db.inventory_stock.put(newStock(generator.id, genAssets.length));
  await db.inventory_assets.bulkPut(genAssets);

  // One demo customer for convenience.
  const cust = {
    id: uuid(),
    customer_no: 'CUS-000001',
    customer_type: 'COMPANY' as const,
    full_name: 'Nimal Perera',
    company_name: 'Nimal Construction',
    primary_phone: '0771234567',
    secondary_phone: '',
    whatsapp: '0771234567',
    email: 'nimal@example.lk',
    address: 'Kadawatha, Sri Lanka',
    billing_address: '',
    site_address: 'Site 4, Malabe',
    id_type: 'NIC' as const,
    id_number: '199012345678',
    id_expiry: '',
    emergency_contact: '',
    notes: '',
    account_status: 'ACTIVE' as const,
    credit_limit: 0,
    created_at: now(),
    updated_at: now(),
    search_blob: '',
  };
  cust.search_blob = buildCustomerSearchBlob(cust);
  await db.customers.put(cust);
  // consume the CUS sequence so the next generated number is CUS-000002
  await db.document_sequences.put({ id: 'CUS', prefix: 'CUS', next_value: 2, padding: 6 });
}
