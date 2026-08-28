import { useState } from 'react';
import { useAuth } from '@/features/auth/authStore';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { toast } from '@/components/toast';
import { confirm } from '@/components/confirm';
import { updateRentalMeta, updateRentalLine, removeRentalLine } from '@/services/rentalService';
import { combineDateTime, toDateInput, toTimeInput } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { RentalDetail } from './useRentalDetail';

interface LineEdit {
  id: string;
  name_en: string;
  name_si: string;
  serialized: boolean;
  returned: number;
  quantity: number;
  unit_rate: number;
  origQuantity: number;
  origRate: number;
  removed: boolean;
}

// Edit an open rental before it is closed (§4). Header fields + per-line quantity/rate/remove.
export function EditRentalModal({ d, onClose }: { d: RentalDetail; onClose: () => void }) {
  const { user } = useAuth();
  const rental = d.rental!;
  const [returnDate, setReturnDate] = useState(toDateInput(rental.expected_return_at));
  const [returnTime, setReturnTime] = useState(toTimeInput(rental.expected_return_at));
  const [reminderDate, setReminderDate] = useState(toDateInput(rental.reminder_at));
  const [reminderTime, setReminderTime] = useState(toTimeInput(rental.reminder_at));
  const [syncReminder, setSyncReminder] = useState(false);
  const [notes, setNotes] = useState(rental.notes);
  const [discount, setDiscount] = useState(rental.discount);
  const [charges, setCharges] = useState(rental.additional_charges);
  const [lines, setLines] = useState<LineEdit[]>(
    d.items.map((i) => ({
      id: i.id, name_en: i.name_en, name_si: i.name_si, serialized: !!i.asset_id, returned: i.returned_quantity,
      quantity: i.quantity, unit_rate: i.unit_rate, origQuantity: i.quantity, origRate: i.unit_rate, removed: false,
    })),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const upd = (id: string, patch: Partial<LineEdit>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  async function save() {
    setBusy(true); setErr(null);
    try {
      await updateRentalMeta(
        rental.id,
        {
          expected_return_at: combineDateTime(returnDate, returnTime),
          reminder_at: combineDateTime(reminderDate, reminderTime),
          notes, discount, additional_charges: charges,
        },
        syncReminder,
        user?.id ?? null,
      );
      for (const l of lines) {
        if (l.removed) { await removeRentalLine(l.id, user?.id ?? null); continue; }
        if (l.quantity !== l.origQuantity || l.unit_rate !== l.origRate) {
          await updateRentalLine(l.id, { quantity: l.quantity, unit_rate: l.unit_rate }, user?.id ?? null);
        }
      }
      toast.success(`${rental.rental_no} updated`);
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Edit ${rental.rental_no}`} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Expected Return Date"><Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} /></Field>
          <Field label="Return Time"><Input type="time" value={returnTime} onChange={(e) => setReturnTime(e.target.value)} /></Field>
          <Field label="Reminder Date"><Input type="date" value={reminderDate} disabled={syncReminder} onChange={(e) => setReminderDate(e.target.value)} /></Field>
          <Field label="Reminder Time"><Input type="time" value={reminderTime} disabled={syncReminder} onChange={(e) => setReminderTime(e.target.value)} /></Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={syncReminder} onChange={(e) => setSyncReminder(e.target.checked)} />
          Match the reminder to the new expected-return date
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Discount (Rs.)"><Input type="number" value={discount} onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)} /></Field>
          <Field label="Additional Charges (Rs.)"><Input type="number" value={charges} onChange={(e) => setCharges(parseFloat(e.target.value) || 0)} /></Field>
        </div>
        <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

        <div>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Line Items</p>
          <div className="space-y-2">
            {lines.map((l) => (
              <div key={l.id} className={`rounded-lg border p-2 ${l.removed ? 'border-red-200 bg-red-50 opacity-60' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <ItemName en={l.name_en} si={l.name_si} sub={l.returned > 0 ? `${l.returned} already returned` : l.serialized ? 'Serialized' : undefined} />
                  {l.removed ? (
                    <Button variant="ghost" onClick={() => upd(l.id, { removed: false })}>Undo</Button>
                  ) : (
                    <Button
                      variant="ghost" className="text-red-600"
                      disabled={l.returned > 0}
                      title={l.returned > 0 ? 'Has returns — reduce quantity instead' : 'Remove line'}
                      onClick={async () => { if (await confirm({ title: 'Remove item?', message: `Remove ${l.name_en} from this rental? Its stock returns to available.`, danger: true, confirmLabel: 'Remove' })) upd(l.id, { removed: true }); }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {!l.removed && (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <Field label="Qty">
                      <Input type="number" min={Math.max(1, l.returned)} disabled={l.serialized} value={l.quantity}
                        onChange={(e) => upd(l.id, { quantity: Math.max(l.returned || 1, parseInt(e.target.value) || 1) })} />
                    </Field>
                    <Field label="Unit Rate"><Input type="number" value={l.unit_rate} onChange={(e) => upd(l.id, { unit_rate: parseFloat(e.target.value) || 0 })} /></Field>
                    <div className="flex items-end text-xs text-slate-400">{l.serialized ? 'Qty fixed at 1' : `min ${Math.max(1, l.returned)}`}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Reducing a quantity or removing a line returns that stock to available and is logged as an adjustment.</p>
        </div>

        <div className="rounded bg-slate-50 p-2 text-right text-sm text-slate-600">Current total: {formatMoney(rental.total, d.settings?.currency)}</div>

        {err && <p className="rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</Button>
        </div>
      </div>
    </Modal>
  );
}
