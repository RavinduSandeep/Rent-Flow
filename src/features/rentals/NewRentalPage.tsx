import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { useSettings } from '@/features/settings/useSettings';
import { Button, Card, CardBody, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { CustomerForm } from '@/features/customers/CustomerForm';
import { searchCustomers, searchItems } from '@/repositories/search';
import { availableQuantity } from '@/services/inventoryService';
import { checkout, computeTotals, lineTotal, findSameDayActiveRental, type CheckoutLineInput } from '@/services/rentalService';
import { toast } from '@/components/toast';
import type { Rental as RentalType } from '@/domain/types';
import { addDays, combineDateTime, differenceInCalendarDays, toDateInput } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { Customer, Item, InventoryAsset, RateType, PaymentMethod } from '@/domain/types';

interface DraftLine extends CheckoutLineInput {
  key: string;
  available: number;
  daily_rate: number;
  weekly_rate: number;
  monthly_rate: number;
  hourly_rate: number;
}

export function NewRentalPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { data: settings } = useSettings();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [custQuery, setCustQuery] = useState('');
  const [custResults, setCustResults] = useState<Customer[]>([]);
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [sameDay, setSameDay] = useState<RentalType | null>(null);
  const [sameDayDismissed, setSameDayDismissed] = useState(false);

  const today = new Date();
  const [startDate, setStartDate] = useState(toDateInput(today.toISOString()));
  const [startTime, setStartTime] = useState('10:00');
  const [returnDate, setReturnDate] = useState(toDateInput(addDays(today, settings?.default_rental_days ?? 2).toISOString()));
  const [returnTime, setReturnTime] = useState('17:00');
  const [reminderDate, setReminderDate] = useState('');
  const [reminderTime, setReminderTime] = useState(settings?.reminder_default_time ?? '09:00');

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [itemQuery, setItemQuery] = useState('');
  const [itemResults, setItemResults] = useState<Item[]>([]);

  const [advance, setAdvance] = useState(0);
  const [advanceMethod, setAdvanceMethod] = useState<PaymentMethod>('CASH');
  const [deposit, setDeposit] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(0);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Preselect a customer if navigated from a customer page.
  useEffect(() => {
    const cid = (location.state as { customerId?: string } | null)?.customerId;
    if (cid) db.customers.get(cid).then((c) => c && setCustomer(c));
  }, [location.state]);

  // Default reminder date follows expected return + configured offset (§55), staff can change.
  useEffect(() => {
    if (!returnDate) return;
    const offset = settings?.reminder_default_offset ?? 'SAME_DAY';
    const base = new Date(`${returnDate}T00:00:00`);
    const d = offset === 'ONE_DAY_BEFORE' ? addDays(base, -1) : offset === 'ONE_DAY_AFTER' ? addDays(base, 1) : base;
    setReminderDate(toDateInput(d.toISOString()));
  }, [returnDate, settings?.reminder_default_offset]);

  useEffect(() => {
    const term = custQuery.trim();
    if (term.length < 2) { setCustResults([]); return; }
    searchCustomers(term, 6).then(setCustResults);
  }, [custQuery]);

  // Same-day active rental detection (§2). Prefer adding to the existing rental.
  useEffect(() => {
    setSameDayDismissed(false);
    if (!customer) { setSameDay(null); return; }
    findSameDayActiveRental(customer.id).then((r) => setSameDay(r ?? null));
  }, [customer]);

  useEffect(() => {
    const term = itemQuery.trim();
    if (term.length < 1) { setItemResults([]); return; }
    searchItems(term, { limit: 8 }).then(setItemResults);
  }, [itemQuery]);

  const durationDays = useMemo(() => {
    const s = new Date(`${startDate}T00:00:00`);
    const e = new Date(`${returnDate}T00:00:00`);
    return Math.max(1, differenceInCalendarDays(e, s));
  }, [startDate, returnDate]);

  async function addItem(item: Item) {
    const available = await availableQuantity(item.id);
    if (available <= 0) { setErr(`${item.name_en} has no available stock`); return; }
    let asset: InventoryAsset | undefined;
    if (item.inventory_type === 'SERIALIZED') {
      asset = await db.inventory_assets.where({ item_id: item.id, status: 'AVAILABLE' }).first();
      if (!asset) { setErr(`No available unit for ${item.name_en}`); return; }
      // avoid adding the same asset twice
      if (lines.some((l) => l.asset_id === asset!.id)) { setErr('That unit is already added'); return; }
    }
    const rate_type: RateType = 'DAILY';
    const unit_rate = item.daily_rate;
    setItemQuery(''); setItemResults([]); setErr(null);
    setLines((ls) => [
      ...ls,
      {
        key: `${item.id}-${asset?.id ?? ls.length}`,
        item_id: item.id,
        name_en: item.name_en,
        name_si: item.name_si,
        asset_id: asset?.id ?? null,
        quantity: 1,
        rate_type,
        unit_rate,
        duration_units: durationDays,
        discount: 0,
        deposit_each: item.security_deposit,
        condition_out: 'GOOD',
        accessories: '',
        notes: '',
        available,
        daily_rate: item.daily_rate,
        weekly_rate: item.weekly_rate,
        monthly_rate: item.monthly_rate,
        hourly_rate: item.hourly_rate,
      },
    ]);
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }
  function removeLine(key: string) {
    setLines((ls) => ls.filter((l) => l.key !== key));
  }

  // keep durations synced when dates change
  useEffect(() => {
    setLines((ls) => ls.map((l) => ({ ...l, duration_units: l.rate_type === 'DAILY' ? durationDays : l.duration_units })));
  }, [durationDays]);

  const totals = computeTotals(lines, discount, charges, settings?.tax_percent ?? 0);
  const suggestedDeposit = useMemo(() => lines.reduce((s, l) => s + l.deposit_each * l.quantity, 0), [lines]);
  useEffect(() => { setDeposit(suggestedDeposit); }, [suggestedDeposit]);

  const canConfirm = customer && lines.length > 0 && startDate && returnDate && reminderDate;

  async function confirm() {
    if (!customer) return;
    setBusy(true); setErr(null);
    try {
      const rental = await checkout({
        customer_id: customer.id,
        start_at: combineDateTime(startDate, startTime),
        expected_return_at: combineDateTime(returnDate, returnTime),
        reminder_at: combineDateTime(reminderDate, reminderTime),
        lines: lines.map(({ key: _k, available: _a, daily_rate: _d, weekly_rate: _w, monthly_rate: _m, hourly_rate: _h, ...rest }) => rest),
        advance_amount: advance,
        advance_method: advanceMethod,
        deposit_amount: deposit,
        discount,
        additional_charges: charges,
        notes,
        user_id: user?.id ?? null,
      });
      toast.success(`Rental ${rental.rental_no} created`);
      navigate(`/rentals/${rental.id}`, { state: { justCreated: true } });
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const currency = settings?.currency ?? 'Rs.';

  return (
    <div>
      <PageHeader title="New Rental" subtitle="Guided checkout" actions={<Button variant="secondary" onClick={() => navigate('/rentals')}>Cancel</Button>} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Step 1 — Customer */}
          <Card>
            <CardBody>
              <StepTitle n={1} title="Customer" />
              {customer ? (
                <div className="flex items-center justify-between rounded-lg bg-brand-50 p-3">
                  <div>
                    <div className="font-medium text-slate-800">{customer.company_name || customer.full_name}</div>
                    <div className="text-xs text-slate-500">{customer.customer_no} · {customer.primary_phone}</div>
                  </div>
                  <Button variant="ghost" onClick={() => setCustomer(null)}>Change</Button>
                </div>
              ) : (
                <div>
                  <div className="flex gap-2">
                    <Input value={custQuery} onChange={(e) => setCustQuery(e.target.value)} placeholder="Search name, phone, NIC, company…" />
                    <Button variant="secondary" onClick={() => setCreatingCustomer(true)}>+ New</Button>
                  </div>
                  {custResults.length > 0 && (
                    <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {custResults.map((c) => (
                        <button key={c.id} className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => { setCustomer(c); setCustQuery(''); setCustResults([]); }}>
                          <span className="text-sm text-slate-800">{c.company_name || c.full_name}</span>
                          <span className="text-xs text-slate-400">{c.primary_phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>

          {/* Same-day rental banner (§2) */}
          {customer && sameDay && !sameDayDismissed && (
            <Card className="border-amber-300 bg-amber-50">
              <CardBody>
                <p className="text-sm font-medium text-amber-800">
                  This customer already has an active rental today: <span className="font-mono">{sameDay.rental_no}</span>
                </p>
                <p className="mt-1 text-xs text-amber-700">Adding to the existing rental keeps everything under one number (recommended).</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button onClick={() => navigate(`/rentals/${sameDay.id}`, { state: { addItems: true } })}>Add items to {sameDay.rental_no}</Button>
                  <Button variant="secondary" onClick={() => navigate(`/rentals/${sameDay.id}`)}>Open existing rental</Button>
                  <Button variant="ghost" onClick={() => setSameDayDismissed(true)}>Create separate rental</Button>
                </div>
              </CardBody>
            </Card>
          )}

          {/* Step 2 & 3 — Dates */}
          <Card>
            <CardBody>
              <StepTitle n={2} title="Dates & Reminder" />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Rental Start Date" required><Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
                <Field label="Start Time"><Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></Field>
                <Field label="Expected Return Date" required><Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} /></Field>
                <Field label="Return Time"><Input type="time" value={returnTime} onChange={(e) => setReturnTime(e.target.value)} /></Field>
                <Field label="Reminder Date" required hint="Defaults from settings; change freely"><Input type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} /></Field>
                <Field label="Reminder Time"><Input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} /></Field>
              </div>
              <p className="mt-2 text-xs text-slate-400">Duration: {durationDays} day(s)</p>
            </CardBody>
          </Card>

          {/* Step 4 — Items */}
          <Card>
            <CardBody>
              <StepTitle n={3} title="Equipment" />
              <div className="relative">
                <Input value={itemQuery} onChange={(e) => setItemQuery(e.target.value)} placeholder="Search item (English / සිංහල / code)…" />
                {itemResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-lg">
                    {itemResults.map((it) => (
                      <button key={it.id} className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => addItem(it)}>
                        <ItemName en={it.name_en} si={it.name_si} sub={it.sku} />
                        <span className="text-xs text-slate-400">{currency} {it.daily_rate.toLocaleString()}/day</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-3 space-y-2">
                {lines.length === 0 && <p className="text-sm text-slate-400">No items added yet.</p>}
                {lines.map((l) => (
                  <div key={l.key} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-start justify-between">
                      <ItemName en={l.name_en} si={l.name_si} sub={l.asset_id ? 'Serialized unit' : `Available: ${l.available}`} />
                      <Button variant="ghost" className="text-red-500" onClick={() => removeLine(l.key)}>Remove</Button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Field label="Qty">
                        <Input
                          type="number"
                          min={1}
                          disabled={!!l.asset_id}
                          value={l.quantity}
                          onChange={(e) => {
                            const q = Math.max(1, parseInt(e.target.value) || 1);
                            if (!l.asset_id && q > l.available) { setErr(`Only ${l.available} available for ${l.name_en}`); return; }
                            setErr(null);
                            updateLine(l.key, { quantity: q });
                          }}
                        />
                      </Field>
                      <Field label="Rate Type">
                        <Select value={l.rate_type} onChange={(e) => {
                          const rt = e.target.value as RateType;
                          const rate = rt === 'DAILY' ? l.daily_rate : rt === 'WEEKLY' ? l.weekly_rate : rt === 'MONTHLY' ? l.monthly_rate : l.hourly_rate;
                          updateLine(l.key, { rate_type: rt, unit_rate: rate });
                        }}>
                          <option value="DAILY">Daily</option>
                          <option value="WEEKLY">Weekly</option>
                          <option value="MONTHLY">Monthly</option>
                          <option value="HOURLY">Hourly</option>
                        </Select>
                      </Field>
                      <Field label="Unit Rate"><Input type="number" value={l.unit_rate} onChange={(e) => updateLine(l.key, { unit_rate: parseFloat(e.target.value) || 0 })} /></Field>
                      <Field label="Units (duration)"><Input type="number" value={l.duration_units} onChange={(e) => updateLine(l.key, { duration_units: parseFloat(e.target.value) || 0 })} /></Field>
                    </div>
                    <div className="mt-1 text-right text-sm font-medium text-slate-700">Line total: {formatMoney(lineTotal(l), currency)}</div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Summary / payment */}
        <div className="space-y-4">
          <Card>
            <CardBody>
              <StepTitle n={4} title="Payment & Deposit" />
              <div className="space-y-2 text-sm">
                <SummaryRow label="Subtotal" value={formatMoney(totals.subtotal, currency)} />
                <Field label="Discount (Rs.)"><Input type="number" value={discount} onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)} /></Field>
                <Field label="Additional Charges (Rs.)"><Input type="number" value={charges} onChange={(e) => setCharges(parseFloat(e.target.value) || 0)} /></Field>
                <SummaryRow label={`Tax (${settings?.tax_percent ?? 0}%)`} value={formatMoney(totals.tax, currency)} />
                <div className="border-t border-slate-200 pt-2">
                  <SummaryRow label="Total" value={formatMoney(totals.total, currency)} bold />
                </div>
                <Field label="Advance Payment (Rs.)"><Input type="number" value={advance} onChange={(e) => setAdvance(parseFloat(e.target.value) || 0)} /></Field>
                <Field label="Advance Method">
                  <Select value={advanceMethod} onChange={(e) => setAdvanceMethod(e.target.value as typeof advanceMethod)}>
                    {['CASH', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
                  </Select>
                </Field>
                <SummaryRow label="Balance" value={formatMoney(totals.total - advance, currency)} />
                <div className="rounded-lg bg-amber-50 p-2">
                  <Field label="Security Deposit (Rs.)" hint="Held separately from rental payment">
                    <Input type="number" value={deposit} onChange={(e) => setDeposit(parseFloat(e.target.value) || 0)} />
                  </Field>
                </div>
                <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              </div>
              {err && <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
              <Button className="mt-3 w-full" disabled={!canConfirm || busy} onClick={confirm}>
                {busy ? 'Processing…' : 'Confirm Checkout'}
              </Button>
              {!canConfirm && <p className="mt-2 text-center text-xs text-slate-400">Select a customer, dates and at least one item.</p>}
            </CardBody>
          </Card>
        </div>
      </div>

      {creatingCustomer && (
        <CustomerForm
          customer={null}
          onClose={() => setCreatingCustomer(false)}
          onSaved={async (id) => { setCreatingCustomer(false); const c = await db.customers.get(id); if (c) setCustomer(c); }}
        />
      )}
    </div>
  );
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
    </div>
  );
}
function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold text-slate-800' : 'text-slate-600'}`}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}
