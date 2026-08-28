import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { useRentalDetail } from '@/features/rentals/useRentalDetail';
import { Badge, Button, Card, CardBody, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { CameraCapture } from '@/components/CameraCapture';
import { processReturn, type ReturnLineInput } from '@/services/returnService';
import { saveAttachment } from '@/services/attachmentService';
import { toast } from '@/components/toast';
import { formatMoney } from '@/lib/money';
import { combineDateTime, toDateInput, toTimeInput } from '@/lib/dates';
import type { ReturnCondition } from '@/domain/types';

interface LineState {
  rental_item_id: string;
  item_id: string;
  name_en: string;
  name_si: string;
  outstanding: number;
  replacement_value: number;
  quantity: number;
  condition: ReturnCondition;
  damage_note: string;
  loss_unit_charge: number; // charge per lost/missing unit
  damage_charge: number; // total charge sent to the service (= loss_unit_charge × qty for losses)
  photo_attachment_ids: string[];
}

const isLoss = (c: ReturnCondition) => c === 'LOST' || c === 'MISSING';

const CONDITIONS: ReturnCondition[] = ['GOOD', 'MINOR_DAMAGE', 'MAJOR_DAMAGE', 'MAINTENANCE_REQUIRED', 'LOST', 'MISSING'];

export function ProcessReturnPage() {
  const { rentalId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const d = useRentalDetail(rentalId);
  const [lines, setLines] = useState<LineState[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cameraFor, setCameraFor] = useState<string | null>(null);
  const nowIso = new Date().toISOString();
  const [returnDate, setReturnDate] = useState(toDateInput(nowIso));
  const [returnTime, setReturnTime] = useState(toTimeInput(nowIso));

  // Replacement values per item (to prefill loss charges).
  const replacementMap = useLiveQuery(async () => {
    const items = await db.items.toArray();
    return Object.fromEntries(items.map((i) => [i.id, i.replacement_value])) as Record<string, number>;
  }, []);

  // Initialize editable lines from outstanding quantities once data loads.
  const initial = useMemo<LineState[]>(() => {
    if (!d?.items) return [];
    return d.items
      .map((it) => ({
        rental_item_id: it.id,
        item_id: it.item_id,
        name_en: it.name_en,
        name_si: it.name_si,
        outstanding: it.quantity - it.returned_quantity,
        replacement_value: replacementMap?.[it.item_id] ?? 0,
        quantity: 0,
        condition: 'GOOD' as ReturnCondition,
        damage_note: '',
        loss_unit_charge: replacementMap?.[it.item_id] ?? 0,
        damage_charge: 0,
        photo_attachment_ids: [] as string[],
      }))
      .filter((l) => l.outstanding > 0);
  }, [d?.items, replacementMap]);

  const state = lines ?? initial;
  const update = (id: string, patch: Partial<LineState>) =>
    setLines(state.map((l) => (l.rental_item_id === id ? { ...l, ...patch } : l)));

  if (!d || !d.rental) return <p className="text-sm text-slate-400">Loading…</p>;
  if (initial.length === 0) {
    return (
      <div>
        <PageHeader title="Process Return" subtitle={d.rental.rental_no} />
        <Card><CardBody>All equipment on this rental has been returned.</CardBody></Card>
        <Button className="mt-4" onClick={() => navigate(`/rentals/${rentalId}`)}>Back to rental</Button>
      </div>
    );
  }

  async function onPhoto(lineId: string, blob: Blob) {
    const attId = await saveAttachment(blob, `return-${lineId}`);
    const l = state.find((x) => x.rental_item_id === lineId);
    if (l) update(lineId, { photo_attachment_ids: [...l.photo_attachment_ids, attId] });
  }

  function setAll() {
    setLines(state.map((l) => ({ ...l, quantity: l.outstanding })));
  }

  async function submit() {
    const payload: ReturnLineInput[] = state
      .filter((l) => l.quantity > 0)
      .map((l) => ({
        rental_item_id: l.rental_item_id,
        quantity: l.quantity,
        condition: l.condition,
        damage_note: l.damage_note,
        damage_charge: l.damage_charge,
        photo_attachment_ids: l.photo_attachment_ids,
      }));
    if (payload.length === 0) { setErr('Enter at least one quantity to return'); return; }
    setBusy(true); setErr(null);
    try {
      await processReturn({
        rental_id: rentalId,
        lines: payload,
        notes: '',
        user_id: user?.id ?? null,
        actual_return_at: combineDateTime(returnDate, returnTime),
      });
      toast.success('Return processed');
      navigate(`/rentals/${rentalId}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const customer = d.customer;

  return (
    <div>
      <PageHeader
        title="Process Return"
        subtitle={`${d.rental.rental_no} · ${customer?.company_name || customer?.full_name || ''}`}
        actions={<Button variant="secondary" onClick={setAll}>Return all</Button>}
      />

      {/* Actual return date/time (§16) — may differ from when it's entered */}
      <Card className="mb-3">
        <CardBody>
          <p className="mb-2 text-sm font-semibold text-slate-700">Actual Return Date / Time</p>
          <div className="grid max-w-md grid-cols-2 gap-2">
            <Field label="Return date"><Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} /></Field>
            <Field label="Return time"><Input type="time" value={returnTime} onChange={(e) => setReturnTime(e.target.value)} /></Field>
          </div>
          <p className="mt-1 text-xs text-slate-400">Charges are calculated from the rental start to this actual return date.</p>
        </CardBody>
      </Card>

      <div className="space-y-3">
        {state.map((l) => (
          <Card key={l.rental_item_id}>
            <CardBody>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ItemName en={l.name_en} si={l.name_si} sub={`Outstanding: ${l.outstanding}`} />
                <div className="flex flex-wrap items-center gap-2">
                  {l.quantity === l.outstanding && l.condition === 'GOOD' && <Badge color="green">Returning all</Badge>}
                  {isLoss(l.condition) && <Badge color="red">{l.condition} × {l.quantity}</Badge>}
                  {/* Quick actions (user request) */}
                  <Button
                    variant="secondary"
                    onClick={() => update(l.rental_item_id, { quantity: l.outstanding, condition: 'GOOD', damage_charge: 0 })}
                  >
                    ALL
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      const count = l.quantity > 0 ? l.quantity : l.outstanding;
                      const unit = l.loss_unit_charge || l.replacement_value || 0;
                      update(l.rental_item_id, {
                        condition: 'LOST',
                        quantity: count,
                        loss_unit_charge: unit,
                        damage_charge: unit * count, // total = per-unit × count
                      });
                    }}
                  >
                    Lost / Missing
                  </Button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Field label={isLoss(l.condition) ? 'Missing / lost count' : 'Returning now'}>
                  <Input
                    type="number"
                    min={0}
                    max={l.outstanding}
                    value={l.quantity}
                    onChange={(e) => {
                      const q = Math.max(0, Math.min(l.outstanding, parseInt(e.target.value) || 0));
                      // keep the loss total in step with the count when it's a loss line
                      const patch: Partial<LineState> = { quantity: q };
                      if (isLoss(l.condition)) patch.damage_charge = (l.loss_unit_charge || 0) * q;
                      update(l.rental_item_id, patch);
                    }}
                  />
                </Field>
                <Field label="Condition">
                  <Select value={l.condition} onChange={(e) => {
                    const c = e.target.value as ReturnCondition;
                    const patch: Partial<LineState> = { condition: c };
                    if (isLoss(c)) {
                      const unit = l.loss_unit_charge || l.replacement_value || 0;
                      patch.loss_unit_charge = unit;
                      patch.damage_charge = unit * (l.quantity || l.outstanding);
                    }
                    if (c === 'GOOD') patch.damage_charge = 0;
                    update(l.rental_item_id, patch);
                  }}>
                    {CONDITIONS.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
                  </Select>
                </Field>
                <div className="flex items-end">
                  <Button variant="secondary" className="w-full" onClick={() => setCameraFor(l.rental_item_id)}>
                    📷 Photo ({l.photo_attachment_ids.length})
                  </Button>
                </div>
              </div>
              {isLoss(l.condition) ? (
                <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Field label="Lost / missing count">
                      <Input
                        type="number" min={1} max={l.outstanding} value={l.quantity}
                        onChange={(e) => {
                          const q = Math.max(0, Math.min(l.outstanding, parseInt(e.target.value) || 0));
                          update(l.rental_item_id, { quantity: q, damage_charge: (l.loss_unit_charge || 0) * q });
                        }}
                      />
                    </Field>
                    <Field label="Charge per unit (Rs.)" hint={l.replacement_value ? `Replacement ${formatMoney(l.replacement_value)}` : undefined}>
                      <Input
                        type="number" value={l.loss_unit_charge}
                        onChange={(e) => {
                          const unit = parseFloat(e.target.value) || 0;
                          update(l.rental_item_id, { loss_unit_charge: unit, damage_charge: unit * l.quantity });
                        }}
                      />
                    </Field>
                    <div className="flex flex-col justify-end">
                      <span className="text-xs text-slate-500">Total loss charge</span>
                      <span className="text-lg font-bold text-red-600">{formatMoney(l.loss_unit_charge * l.quantity)}</span>
                      <span className="text-[10px] text-slate-400">{l.quantity} × {formatMoney(l.loss_unit_charge)}</span>
                    </div>
                  </div>
                  <Field label="Missing / lost note">
                    <Textarea rows={2} value={l.damage_note} onChange={(e) => update(l.rental_item_id, { damage_note: e.target.value })} placeholder="e.g. Customer reported unit not found on site" />
                  </Field>
                </div>
              ) : l.condition !== 'GOOD' ? (
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Field label="Damage note">
                      <Textarea rows={2} value={l.damage_note} onChange={(e) => update(l.rental_item_id, { damage_note: e.target.value })} placeholder="Describe the damage" />
                    </Field>
                  </div>
                  <Field label="Damage charge (Rs.)">
                    <Input type="number" value={l.damage_charge} onChange={(e) => update(l.rental_item_id, { damage_charge: parseFloat(e.target.value) || 0 })} />
                  </Field>
                </div>
              ) : null}
            </CardBody>
          </Card>
        ))}
      </div>

      {err && <p className="mt-3 rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => navigate(`/rentals/${rentalId}`)}>Cancel</Button>
        <Button onClick={submit} disabled={busy}>{busy ? 'Processing…' : 'Confirm Return'}</Button>
      </div>

      <CameraCapture
        open={cameraFor !== null}
        title="Return / Damage Photo"
        onClose={() => setCameraFor(null)}
        onCapture={(blob) => cameraFor && onPhoto(cameraFor, blob)}
      />
    </div>
  );
}
