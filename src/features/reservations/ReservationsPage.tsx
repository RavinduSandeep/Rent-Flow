import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Button, Card, CardBody, EmptyState, Field, Input, Modal, PageHeader, Textarea } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { toast } from '@/components/toast';
import { confirm } from '@/components/confirm';
import { searchCustomers, searchItems } from '@/repositories/search';
import { useSettings } from '@/features/settings/useSettings';
import {
  createReservation, recordReservationAdvance, changeReservationDate, cancelReservation, convertToRental,
  requiredAdvanceFor, type ReservationLineInput,
} from '@/services/reservationService';
import { addDays, combineDateTime, fmtDate, fmtDateTime, toDateInput } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { Customer, Item, Reservation, ReservationStatus } from '@/domain/types';

const STATUS_COLOR: Record<ReservationStatus, string> = {
  DRAFT: 'slate', AWAITING_ADVANCE: 'amber', CONFIRMED: 'green', READY_FOR_RENTAL: 'blue',
  CONVERTED_TO_RENTAL: 'purple', CANCELLED: 'slate', EXPIRED: 'slate',
};

export function ReservationsPage() {
  const { can } = useAuth();
  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const reservations = useLiveQuery(async () => {
    const rows = await db.reservations.reverse().sortBy('created_at');
    const customers = await db.customers.toArray();
    const cmap = Object.fromEntries(customers.map((c) => [c.id, c])) as Record<string, Customer>;
    return rows.map((r) => ({ r, c: cmap[r.customer_id] }));
  }, []);

  return (
    <div>
      <PageHeader
        title="Reservations"
        subtitle="Future bookings — protected once advance is paid"
        actions={can('reservations.manage') && <Button onClick={() => setCreating(true)}>+ New Reservation</Button>}
      />

      {reservations && reservations.length === 0 ? (
        <EmptyState title="No reservations yet" hint="Create a reservation to hold equipment for a future date." />
      ) : (
        <div className="space-y-2">
          {reservations?.map(({ r, c }) => (
            <Card key={r.id}>
              <CardBody className="flex flex-wrap items-center justify-between gap-3">
                <button className="text-left" onClick={() => setDetailId(r.id)}>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{r.reservation_no}</span>
                    <Badge color={STATUS_COLOR[r.status]}>{r.status.replace(/_/g, ' ')}</Badge>
                    {r.locked && <Badge color="amber">🔒 Locked</Badge>}
                  </div>
                  <div className="text-sm font-medium text-slate-800">{c ? c.company_name || c.full_name : '—'}</div>
                  <div className="text-xs text-slate-400">{fmtDate(r.expected_start_at)} → {fmtDate(r.expected_return_at)} · Est. {formatMoney(r.estimated_value)}</div>
                </button>
                <div className="text-right text-xs text-slate-500">
                  <div>Advance: {formatMoney(r.advance_paid)} / {formatMoney(r.required_advance)}</div>
                  <Button variant="secondary" onClick={() => setDetailId(r.id)}>Open</Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {creating && <NewReservationModal onClose={() => setCreating(false)} />}
      {detailId && <ReservationDetailModal reservationId={detailId} onClose={() => setDetailId(null)} />}
    </div>
  );
}

interface DraftLine extends ReservationLineInput { key: string; }

function NewReservationModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { data: settings } = useSettings();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState<Customer[]>([]);
  const today = new Date();
  const [startDate, setStartDate] = useState(toDateInput(addDays(today, 1).toISOString()));
  const [returnDate, setReturnDate] = useState(toDateInput(addDays(today, 3).toISOString()));
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [itemQuery, setItemQuery] = useState('');
  const [itemResults, setItemResults] = useState<Item[]>([]);
  const [deposit, setDeposit] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { const t = custQuery.trim(); if (t.length < 2) { setCustResults([]); return; } searchCustomers(t, 6).then(setCustResults); }, [custQuery]);
  useEffect(() => { const t = itemQuery.trim(); if (!t) { setItemResults([]); return; } searchItems(t, { limit: 8 }).then(setItemResults); }, [itemQuery]);

  const estimated = lines.reduce((s, l) => s + l.unit_rate * l.duration_units * l.quantity, 0);
  const required = settings ? requiredAdvanceFor(estimated, settings) : 0;

  function addItem(it: Item) {
    setItemQuery(''); setItemResults([]);
    setLines((ls) => [...ls, {
      key: `${it.id}-${ls.length}`, item_id: it.id, name_en: it.name_en, name_si: it.name_si, asset_id: null,
      quantity: 1, rate_type: 'DAILY', unit_rate: it.daily_rate, duration_units: 2, deposit_each: it.security_deposit, notes: '',
    }]);
    setDeposit((d) => d + it.security_deposit);
  }

  async function save() {
    if (!customer) { setErr('Select a customer'); return; }
    if (lines.length === 0) { setErr('Add at least one item'); return; }
    setBusy(true); setErr(null);
    try {
      await createReservation({
        customer_id: customer.id,
        expected_start_at: combineDateTime(startDate, '09:00'),
        expected_return_at: combineDateTime(returnDate, '17:00'),
        reminder_at: combineDateTime(returnDate, settings?.reminder_default_time ?? '09:00'),
        lines: lines.map(({ key: _k, ...rest }) => rest),
        deposit_estimate: deposit,
        notes,
        user_id: user?.id ?? null,
      });
      toast.success('Reservation created');
      onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title="New Reservation" wide>
      <div className="space-y-3">
        {customer ? (
          <div className="flex items-center justify-between rounded-lg bg-brand-50 p-2">
            <span className="text-sm font-medium">{customer.company_name || customer.full_name}</span>
            <Button variant="ghost" onClick={() => setCustomer(null)}>Change</Button>
          </div>
        ) : (
          <div>
            <Input value={custQuery} onChange={(e) => setCustQuery(e.target.value)} placeholder="Search customer…" />
            {custResults.length > 0 && (
              <div className="mt-1 divide-y divide-slate-100 rounded border border-slate-200">
                {custResults.map((c) => (
                  <button key={c.id} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setCustomer(c); setCustQuery(''); setCustResults([]); }}>
                    {c.company_name || c.full_name} · {c.primary_phone}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Field label="Expected Start"><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
          <Field label="Expected Return"><Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} /></Field>
        </div>

        <div className="relative">
          <Input value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} placeholder="Search item (English / සිංහල)…" />
          {itemResults.length > 0 && (
            <div className="absolute z-20 mt-1 w-full divide-y divide-slate-100 rounded border border-slate-200 bg-white shadow-lg">
              {itemResults.map((it) => (
                <button key={it.id} className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => addItem(it)}>
                  <ItemName en={it.name_en} si={it.name_si} sub={it.sku} />
                  <span className="text-xs text-slate-400">Rs. {it.daily_rate.toLocaleString()}/day</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {lines.map((l) => (
          <div key={l.key} className="grid grid-cols-4 items-end gap-2 rounded border border-slate-200 p-2">
            <div className="col-span-4 sm:col-span-1"><ItemName en={l.name_en} si={l.name_si} /></div>
            <Field label="Qty"><Input type="number" value={l.quantity} onChange={(e) => setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, quantity: Math.max(1, parseInt(e.target.value) || 1) } : x))} /></Field>
            <Field label="Rate"><Input type="number" value={l.unit_rate} onChange={(e) => setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, unit_rate: parseFloat(e.target.value) || 0 } : x))} /></Field>
            <Field label="Days"><Input type="number" value={l.duration_units} onChange={(e) => setLines((ls) => ls.map((x) => x.key === l.key ? { ...x, duration_units: parseFloat(e.target.value) || 0 } : x))} /></Field>
          </div>
        ))}

        <div className="grid grid-cols-2 gap-2">
          <Field label="Deposit estimate (Rs.)"><Input type="number" value={deposit} onChange={(e) => setDeposit(parseFloat(e.target.value) || 0)} /></Field>
          <div className="flex flex-col justify-end text-sm text-slate-600">
            <div>Estimated value: <b>{formatMoney(estimated)}</b></div>
            <div>Required advance: <b>{formatMoney(required)}</b></div>
          </div>
        </div>
        <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

        {err && <p className="rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Create Reservation</Button>
        </div>
      </div>
    </Modal>
  );
}

function ReservationDetailModal({ reservationId, onClose }: { reservationId: string; onClose: () => void }) {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const authorized = role() === 'ADMIN' || role() === 'MANAGER';
  const data = useLiveQuery(async () => {
    const r = await db.reservations.get(reservationId);
    if (!r) return null;
    const items = await db.reservation_items.where('reservation_id').equals(reservationId).toArray();
    const changes = await db.reservation_changes.where('reservation_id').equals(reservationId).reverse().sortBy('created_at');
    const customer = await db.customers.get(r.customer_id);
    return { r, items, changes, customer };
  }, [reservationId]);

  const [advance, setAdvance] = useState(0);
  const [changeMode, setChangeMode] = useState(false);
  const [newStart, setNewStart] = useState('');
  const [newReturn, setNewReturn] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);

  if (!data) return null;
  const { r, items, changes, customer } = data as { r: Reservation; items: typeof data.items; changes: typeof data.changes; customer?: Customer };

  async function doAdvance() {
    setErr(null);
    try { await recordReservationAdvance(reservationId, advance, user?.id ?? null); toast.success('Advance recorded — reservation locked'); setAdvance(0); }
    catch (e) { setErr((e as Error).message); }
  }
  async function doChangeDate() {
    setErr(null);
    try {
      await changeReservationDate({
        reservationId, newStart: combineDateTime(newStart, '09:00'), newReturn: combineDateTime(newReturn, '17:00'),
        reason, authorized, userId: user?.id ?? null,
      });
      toast.success('Reservation date changed'); setChangeMode(false); setReason('');
    } catch (e) { setErr((e as Error).message); }
  }
  async function doCancel() {
    if (!(await confirm({ title: 'Cancel reservation?', message: 'The reservation is kept in history. Advance refund is handled separately.', danger: true, confirmLabel: 'Cancel reservation' }))) return;
    try { await cancelReservation(reservationId, reason || 'Cancelled by staff', user?.id ?? null); toast.success('Reservation cancelled'); }
    catch (e) { setErr((e as Error).message); }
  }
  async function doConvert() {
    if (!(await confirm({ title: 'Convert to rental?', message: 'Creates (or adds to a same-day) rental and applies the advance.', confirmLabel: 'Convert' }))) return;
    try { const rentalId = await convertToRental(reservationId, user?.id ?? null); toast.success('Converted to rental'); onClose(); navigate(`/rentals/${rentalId}`); }
    catch (e) { setErr((e as Error).message); }
  }

  const active = r.status !== 'CANCELLED' && r.status !== 'CONVERTED_TO_RENTAL';

  return (
    <Modal open onClose={onClose} title={`${r.reservation_no} · ${customer?.company_name || customer?.full_name || ''}`} wide>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={STATUS_COLOR[r.status]}>{r.status.replace(/_/g, ' ')}</Badge>
          {r.locked && <Badge color="amber">🔒 Financially locked</Badge>}
        </div>
        {r.locked && active && (
          <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">Advance payment has been received. Critical fields are locked; manager authorization is required to change dates.</p>
        )}

        <div className="grid grid-cols-2 gap-2 text-slate-600">
          <div>Start: <b>{fmtDate(r.expected_start_at)}</b></div>
          <div>Return: <b>{fmtDate(r.expected_return_at)}</b></div>
          <div>Estimated: <b>{formatMoney(r.estimated_value)}</b></div>
          <div>Advance: <b>{formatMoney(r.advance_paid)}</b> / {formatMoney(r.required_advance)}</div>
        </div>

        <div className="rounded border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Line</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id}><td className="px-3 py-2"><ItemName en={i.name_en} si={i.name_si} /></td><td className="px-3 py-2 text-right">{i.quantity}</td><td className="px-3 py-2 text-right">{formatMoney(i.line_total)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        {active && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Record advance (Rs.)"><Input type="number" value={advance} onChange={(e) => setAdvance(parseFloat(e.target.value) || 0)} /></Field>
              <Button onClick={doAdvance} disabled={advance <= 0}>Record Advance</Button>
              <Button variant="secondary" onClick={() => { setChangeMode((v) => !v); setNewStart(toDateInput(r.expected_start_at)); setNewReturn(toDateInput(r.expected_return_at)); }}>Change Date</Button>
              <Button variant="success" onClick={doConvert}>Convert to Rental</Button>
              <Button variant="danger" onClick={doCancel}>Cancel</Button>
            </div>
            {changeMode && (
              <div className="grid grid-cols-1 gap-2 rounded border border-slate-200 bg-white p-2 sm:grid-cols-3">
                <Field label="New start"><Input type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} /></Field>
                <Field label="New return"><Input type="date" value={newReturn} onChange={(e) => setNewReturn(e.target.value)} /></Field>
                <div className="sm:col-span-3"><Field label="Reason (required)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
                <div><Button onClick={doChangeDate}>Save new date</Button></div>
                {r.locked && !authorized && <p className="sm:col-span-3 text-xs text-red-600">You are not authorized to change a locked reservation.</p>}
              </div>
            )}
          </div>
        )}

        {err && <p className="rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}

        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase text-slate-400">Change History</h4>
          <ul className="space-y-1">
            {changes.map((c) => (
              <li key={c.id} className="flex justify-between rounded border border-slate-100 px-2 py-1 text-xs text-slate-500">
                <span>{c.type.replace(/_/g, ' ')} {c.reason ? `· ${c.reason}` : ''}</span>
                <span>{fmtDateTime(c.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
