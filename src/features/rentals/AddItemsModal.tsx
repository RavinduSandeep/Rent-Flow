import { useEffect, useState } from 'react';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { toast } from '@/components/toast';
import { searchItems } from '@/repositories/search';
import { availableQuantity } from '@/services/inventoryService';
import { addItemsToRental, lineTotal, type CheckoutLineInput } from '@/services/rentalService';
import { formatMoney } from '@/lib/money';
import type { Item, InventoryAsset, RateType } from '@/domain/types';

interface DraftLine extends CheckoutLineInput { key: string; available: number; }

// Add more equipment to an existing active rental (§3). Same inventory validation as checkout.
export function AddItemsModal({ rentalId, rentalNo, onClose }: { rentalId: string; rentalNo: string; onClose: () => void }) {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Item[]>([]);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [deposit, setDeposit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (!term) { setResults([]); return; }
    searchItems(term, { limit: 8 }).then(setResults);
  }, [q]);

  async function add(item: Item) {
    const available = await availableQuantity(item.id);
    if (available <= 0) { setErr(`${item.name_en} has no available stock`); return; }
    let asset: InventoryAsset | undefined;
    if (item.inventory_type === 'SERIALIZED') {
      asset = await db.inventory_assets.where({ item_id: item.id, status: 'AVAILABLE' }).first();
      if (!asset || lines.some((l) => l.asset_id === asset!.id)) { setErr('No free unit to add'); return; }
    }
    setErr(null); setQ(''); setResults([]);
    setLines((ls) => [...ls, {
      key: `${item.id}-${asset?.id ?? ls.length}`, item_id: item.id, name_en: item.name_en, name_si: item.name_si,
      asset_id: asset?.id ?? null, quantity: 1, rate_type: 'DAILY', unit_rate: item.daily_rate, duration_units: 1,
      discount: 0, deposit_each: item.security_deposit, condition_out: 'GOOD', accessories: '', notes: '', available,
    }]);
  }

  const update = (key: string, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function confirm() {
    if (lines.length === 0) return;
    setBusy(true); setErr(null);
    try {
      await addItemsToRental(rentalId, lines.map(({ key: _k, available: _a, ...rest }) => rest), user?.id ?? null, deposit);
      toast.success(`${lines.length} item(s) added to ${rentalNo}`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Add items to ${rentalNo}`} wide>
      <div className="relative">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item (English / සිංහල / code)…" autoFocus />
        {results.length > 0 && (
          <div className="absolute z-20 mt-1 w-full divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-lg">
            {results.map((it) => (
              <button key={it.id} className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => add(it)}>
                <ItemName en={it.name_en} si={it.name_si} sub={it.sku} />
                <span className="text-xs text-slate-400">Rs. {it.daily_rate.toLocaleString()}/day</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2">
        {lines.length === 0 && <p className="text-sm text-slate-400">Search and add items above.</p>}
        {lines.map((l) => (
          <div key={l.key} className="rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <ItemName en={l.name_en} si={l.name_si} sub={l.asset_id ? 'Serialized unit' : `Available: ${l.available}`} />
              <Button variant="ghost" className="text-red-500" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>Remove</Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Qty">
                <Input type="number" min={1} disabled={!!l.asset_id} value={l.quantity}
                  onChange={(e) => { const q2 = Math.max(1, parseInt(e.target.value) || 1); if (!l.asset_id && q2 > l.available) { setErr(`Only ${l.available} available`); return; } setErr(null); update(l.key, { quantity: q2 }); }} />
              </Field>
              <Field label="Rate Type">
                <Select value={l.rate_type} onChange={(e) => update(l.key, { rate_type: e.target.value as RateType })}>
                  {['DAILY', 'WEEKLY', 'MONTHLY', 'HOURLY'].map((r) => <option key={r} value={r}>{r}</option>)}
                </Select>
              </Field>
              <Field label="Unit Rate"><Input type="number" value={l.unit_rate} onChange={(e) => update(l.key, { unit_rate: parseFloat(e.target.value) || 0 })} /></Field>
              <Field label="Units"><Input type="number" value={l.duration_units} onChange={(e) => update(l.key, { duration_units: parseFloat(e.target.value) || 0 })} /></Field>
            </div>
            <div className="mt-1 text-right text-sm text-slate-600">Line: {formatMoney(lineTotal(l))}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 max-w-xs">
        <Field label="Additional Security Deposit (Rs.)"><Input type="number" value={deposit} onChange={(e) => setDeposit(parseFloat(e.target.value) || 0)} /></Field>
      </div>

      {err && <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={confirm} disabled={busy || lines.length === 0}>{busy ? 'Adding…' : 'Add to Rental'}</Button>
      </div>
    </Modal>
  );
}
