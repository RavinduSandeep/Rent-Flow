import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Button, Card, CardBody, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { createItem, updateItem, archiveItem, addAsset, type ItemFormData } from '@/services/itemService';
import type { Item, InventoryStock, Category, Condition } from '@/domain/types';

const emptyForm: ItemFormData = {
  sku: '', name_en: '', name_si: '', alternative_name: '', category_id: null, description: '',
  inventory_type: 'BULK', brand: '', model: '', barcode: '', purchase_price: 0, replacement_value: 0,
  security_deposit: 0, hourly_rate: 0, daily_rate: 0, weekly_rate: 0, monthly_rate: 0,
  total_quantity: 0, min_available: 0, storage_location: 'Main Store', condition: 'GOOD', notes: '',
};

export function InventoryPage() {
  const { user, can } = useAuth();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);
  const [creating, setCreating] = useState(false);
  const [assetsFor, setAssetsFor] = useState<Item | null>(null);

  const items = useLiveQuery(async () => {
    const all = await db.items.toArray();
    const term = q.trim().toLowerCase();
    return all
      .filter((i) => (term ? term.split(/\s+/).every((t) => i.search_blob.includes(t)) : true))
      .sort((a, b) => a.name_en.localeCompare(b.name_en));
  }, [q]);
  const stocks = useLiveQuery(async () => {
    const rows = await db.inventory_stock.toArray();
    return Object.fromEntries(rows.map((r) => [r.item_id, r]));
  }, []) as Record<string, InventoryStock> | undefined;
  const categories = useLiveQuery(() => db.categories.toArray(), []) as Category[] | undefined;

  const manage = can('inventory.manage');

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle="Bulk & serialized equipment — English + Sinhala"
        actions={manage && <Button onClick={() => { setCreating(true); }}>+ Add Inventory</Button>}
      />
      <Card className="mb-4">
        <CardBody>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search (English / සිංහල / code / serial)…" />
        </CardBody>
      </Card>

      {items && items.length === 0 ? (
        <EmptyState title="No items found" hint="Try a different search or add new inventory." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Code / Type</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3 text-right">Rented</th>
                <th className="px-4 py-3 text-right">Other</th>
                <th className="px-4 py-3">Daily</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items?.map((it) => {
                const s = stocks?.[it.id];
                const other = s ? s.reserved + s.maintenance + s.damaged + s.lost : 0;
                const low = s && s.available <= it.min_available && it.min_available > 0;
                return (
                  <tr key={it.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <ItemName en={it.name_en} si={it.name_si} sub={it.alternative_name || undefined} />
                      {it.status === 'ARCHIVED' && <Badge>Archived</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-slate-600">{it.sku}</div>
                      <Badge color={it.inventory_type === 'SERIALIZED' ? 'purple' : 'slate'}>{it.inventory_type}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">{s?.total ?? 0}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={low ? 'font-semibold text-red-600' : 'text-emerald-700'}>{s?.available ?? 0}</span>
                    </td>
                    <td className="px-4 py-3 text-right text-blue-700">{s?.rented ?? 0}</td>
                    <td className="px-4 py-3 text-right text-slate-500">{other}</td>
                    <td className="px-4 py-3 text-slate-600">Rs. {it.daily_rate.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        {it.inventory_type === 'SERIALIZED' && (
                          <Button variant="ghost" onClick={() => setAssetsFor(it)}>Units</Button>
                        )}
                        {manage && <Button variant="ghost" onClick={() => setEditing(it)}>Edit</Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(creating || editing) && (
        <ItemFormModal
          item={editing}
          categories={categories ?? []}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSave={async (data) => {
            if (editing) await updateItem(editing.id, data, user?.id ?? null);
            else await createItem(data, user?.id ?? null);
            setCreating(false); setEditing(null);
          }}
          onArchive={editing ? async () => { await archiveItem(editing.id, user?.id ?? null); setEditing(null); } : undefined}
        />
      )}

      {assetsFor && (
        <AssetsModal item={assetsFor} onClose={() => setAssetsFor(null)} userId={user?.id ?? null} />
      )}
    </div>
  );
}

function num(v: string): number {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}

function ItemFormModal({
  item, categories, onClose, onSave, onArchive,
}: {
  item: Item | null;
  categories: Category[];
  onClose: () => void;
  onSave: (data: ItemFormData) => Promise<void>;
  onArchive?: () => Promise<void>;
}) {
  const [form, setForm] = useState<ItemFormData>(
    item
      ? { ...emptyForm, ...item, category_id: item.category_id }
      : emptyForm,
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Partial<ItemFormData>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    if (!form.name_en.trim()) { setErr('English name is required'); return; }
    if (!form.sku.trim()) { setErr('Item code is required'); return; }
    setBusy(true); setErr(null);
    try { await onSave(form); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={item ? `Edit ${item.name_en}` : 'Add Inventory Item'} wide>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Item Name — English" required>
          <Input value={form.name_en} onChange={(e) => set({ name_en: e.target.value })} />
        </Field>
        <Field label="Item Name — Sinhala" hint="Type in Sinhala directly">
          <Input className="si" value={form.name_si} onChange={(e) => set({ name_si: e.target.value })} placeholder="උදා: කොන්ක්‍රීට් මික්සර්" />
        </Field>
        <Field label="Alternative / Common Name">
          <Input value={form.alternative_name} onChange={(e) => set({ alternative_name: e.target.value })} />
        </Field>
        <Field label="Item Code (SKU)" required>
          <Input value={form.sku} onChange={(e) => set({ sku: e.target.value })} />
        </Field>
        <Field label="Category">
          <Select value={form.category_id ?? ''} onChange={(e) => set({ category_id: e.target.value || null })}>
            <option value="">— None —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.category_name_en} · {c.category_name_si}</option>
            ))}
          </Select>
        </Field>
        <Field label="Inventory Type">
          <Select value={form.inventory_type} disabled={!!item} onChange={(e) => set({ inventory_type: e.target.value as 'BULK' | 'SERIALIZED' })}>
            <option value="BULK">Bulk (quantity based)</option>
            <option value="SERIALIZED">Serialized (per-unit)</option>
          </Select>
        </Field>
        <Field label="Brand"><Input value={form.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
        <Field label="Model"><Input value={form.model} onChange={(e) => set({ model: e.target.value })} /></Field>
        <Field label="Barcode"><Input value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} /></Field>
        {form.inventory_type === 'BULK' && (
          <Field label="Total Quantity Owned" hint="Only Purchase/Adjustment changes this later">
            <Input type="number" value={form.total_quantity} disabled={!!item} onChange={(e) => set({ total_quantity: num(e.target.value) })} />
          </Field>
        )}
        <Field label="Min Available (low-stock)"><Input type="number" value={form.min_available} onChange={(e) => set({ min_available: num(e.target.value) })} /></Field>
        <Field label="Daily Rate (Rs.)"><Input type="number" value={form.daily_rate} onChange={(e) => set({ daily_rate: num(e.target.value) })} /></Field>
        <Field label="Weekly Rate (Rs.)"><Input type="number" value={form.weekly_rate} onChange={(e) => set({ weekly_rate: num(e.target.value) })} /></Field>
        <Field label="Monthly Rate (Rs.)"><Input type="number" value={form.monthly_rate} onChange={(e) => set({ monthly_rate: num(e.target.value) })} /></Field>
        <Field label="Hourly Rate (Rs.)"><Input type="number" value={form.hourly_rate} onChange={(e) => set({ hourly_rate: num(e.target.value) })} /></Field>
        <Field label="Security Deposit (Rs.)"><Input type="number" value={form.security_deposit} onChange={(e) => set({ security_deposit: num(e.target.value) })} /></Field>
        <Field label="Replacement Value (Rs.)"><Input type="number" value={form.replacement_value} onChange={(e) => set({ replacement_value: num(e.target.value) })} /></Field>
        <Field label="Storage Location"><Input value={form.storage_location} onChange={(e) => set({ storage_location: e.target.value })} /></Field>
        <Field label="Condition">
          <Select value={form.condition} onChange={(e) => set({ condition: e.target.value as Condition })}>
            {['NEW', 'GOOD', 'FAIR', 'POOR'].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      </div>
      {err && <p className="mt-3 rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
      <div className="mt-4 flex items-center justify-between">
        {onArchive ? <Button variant="ghost" className="text-red-600" onClick={onArchive}>Archive</Button> : <span />}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>
    </Modal>
  );
}

function AssetsModal({ item, onClose, userId }: { item: Item; onClose: () => void; userId: string | null }) {
  const assets = useLiveQuery(() => db.inventory_assets.where('item_id').equals(item.id).toArray(), [item.id]);
  const [serial, setSerial] = useState('');
  const list = useMemo(() => (assets ?? []).sort((a, b) => a.asset_code.localeCompare(b.asset_code)), [assets]);

  return (
    <Modal open onClose={onClose} title={`Units — ${item.name_en}`} wide>
      <div className="mb-3 flex gap-2">
        <Input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Serial number (optional)" />
        <Button onClick={async () => { await addAsset(item.id, serial, 'GOOD', userId); setSerial(''); }}>+ Add Unit</Button>
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Asset Code</th><th className="px-3 py-2">Serial</th><th className="px-3 py-2">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2 font-mono text-xs">{a.asset_code}</td>
                <td className="px-3 py-2">{a.serial_number || '—'}</td>
                <td className="px-3 py-2"><Badge color={a.status === 'AVAILABLE' ? 'green' : a.status === 'RENTED' ? 'blue' : 'amber'}>{a.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
