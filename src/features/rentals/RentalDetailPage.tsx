import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/authStore';
import { useRentalDetail } from './useRentalDetail';
import { Badge, Button, Card, CardBody, PageHeader } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { RentalStatusBadge } from '@/components/StatusBadges';
import { PaymentModal } from '@/features/payments/PaymentModal';
import { FollowupModal } from '@/features/reminders/FollowupModal';
import { AddItemsModal } from './AddItemsModal';
import { EditRentalModal } from './EditRentalModal';
import { DocumentModal } from '@/documents/DocumentModal';
import { Invoice, HandoverNote, FinalInvoice } from '@/documents/RentalDocuments';
import { closeRental } from '@/services/returnService';
import { computeFinalInvoice, type FinalInvoiceBreakdown } from '@/services/invoiceService';
import { toast } from '@/components/toast';
import { confirm } from '@/components/confirm';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

export function RentalDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can, user } = useAuth();
  const d = useRentalDetail(id);
  const location = useLocation();
  const [pay, setPay] = useState(false);
  const [followup, setFollowup] = useState(false);
  const [addItems, setAddItems] = useState(false);
  const [editRental, setEditRental] = useState(false);
  const [doc, setDoc] = useState<'invoice' | 'handover' | 'final' | null>(null);
  const [finalBreakdown, setFinalBreakdown] = useState<FinalInvoiceBreakdown | null>(null);

  // Open the Add-Items flow if navigated here from the same-day rental banner.
  useEffect(() => {
    if ((location.state as { addItems?: boolean } | null)?.addItems) setAddItems(true);
  }, [location.state]);

  async function openFinalInvoice() {
    const breakdown = await computeFinalInvoice(id);
    setFinalBreakdown(breakdown);
    setDoc('final');
  }

  async function onCloseRental() {
    if (await confirm({ title: 'Close rental?', message: 'This finalizes the rental. Continue?', confirmLabel: 'Close rental' })) {
      await closeRental(id, user?.id ?? null);
      toast.success('Rental closed');
    }
  }

  if (!d || !d.rental) return <p className="text-sm text-slate-400">Loading…</p>;
  const { rental, items, customer, payments, followups } = d;
  const currency = d.settings?.currency ?? 'Rs.';
  const paid = payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
  const outstanding = items.reduce((s, i) => s + (i.quantity - i.returned_quantity), 0);
  const balance = rental.total - paid;

  return (
    <div>
      <PageHeader
        title={rental.rental_no}
        subtitle={customer ? `${customer.company_name || customer.full_name} · ${customer.primary_phone}` : ''}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDoc('handover')}>Issue Document</Button>
            <Button variant="secondary" onClick={openFinalInvoice}>Final Invoice</Button>
            {rental.status !== 'CLOSED' && rental.status !== 'CANCELLED' && can('rentals.create') && (
              <Button variant="secondary" onClick={() => setEditRental(true)}>Edit</Button>
            )}
            {(rental.status === 'CHECKED_OUT' || rental.status === 'PARTIALLY_RETURNED') && can('rentals.create') && (
              <Button variant="secondary" onClick={() => setAddItems(true)}>+ Add Items</Button>
            )}
            {can('payments.manage') && <Button variant="secondary" onClick={() => setPay(true)}>Record Payment</Button>}
            {outstanding > 0 && can('returns.process') && <Button onClick={() => navigate(`/returns/${rental.id}`)}>Process Return</Button>}
            {outstanding === 0 && rental.status === 'RETURNED' && (
              <Button variant="success" onClick={onCloseRental}>Close Rental</Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <RentalStatusBadge status={rental.status} />
        {outstanding > 0 ? <Badge color="amber">{outstanding} item(s) outstanding</Badge> : <Badge color="green">All returned</Badge>}
        {customer && <Link to={`/customers/${customer.id}`} className="text-xs text-brand-600">View customer →</Link>}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardBody>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Equipment</h3>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-400">
                  <tr><th className="py-1">Item</th><th className="py-1 text-right">Rented</th><th className="py-1 text-right">Returned</th><th className="py-1 text-right">Outstanding</th><th className="py-1 text-right">Line</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it) => {
                    const out = it.quantity - it.returned_quantity;
                    return (
                      <tr key={it.id}>
                        <td className="py-2"><ItemName en={it.name_en} si={it.name_si} /></td>
                        <td className="py-2 text-right">{it.quantity}</td>
                        <td className="py-2 text-right text-emerald-700">{it.returned_quantity}</td>
                        <td className={`py-2 text-right ${out > 0 ? 'font-semibold text-amber-600' : 'text-slate-400'}`}>{out}</td>
                        <td className="py-2 text-right">{formatMoney(it.line_total, currency)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-700">Follow-up History</h3>
                {can('reminders.manage') && customer && <Button variant="ghost" onClick={() => setFollowup(true)}>+ Add Follow-up</Button>}
              </div>
              {followups.length === 0 ? (
                <p className="text-sm text-slate-400">No contact recorded.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {followups.map((f) => (
                    <li key={f.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                      <div className="flex justify-between text-xs text-slate-400"><span>{f.contact_method.replace(/_/g, ' ')}</span><span>{fmtDateTime(f.contacted_at)}</span></div>
                      <div className="text-slate-700">{f.notes || f.outcome}</div>
                      {f.next_followup_at && <div className="text-xs text-amber-600">Next: {fmtDateTime(f.next_followup_at)}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-1 text-sm">
              <h3 className="mb-1 text-sm font-semibold text-slate-700">Dates</h3>
              <Row label="Start" value={fmtDate(rental.start_at)} />
              <Row label="Expected Return" value={fmtDate(rental.expected_return_at)} />
              <Row label="Reminder" value={fmtDateTime(rental.reminder_at)} />
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-1 text-sm">
              <h3 className="mb-1 text-sm font-semibold text-slate-700">Finance</h3>
              <Row label="Total" value={formatMoney(rental.total, currency)} />
              <Row label="Paid" value={formatMoney(paid, currency)} />
              <Row label="Balance" value={formatMoney(balance, currency)} bold />
              <Row label="Deposit Held" value={formatMoney(rental.deposit_total, currency)} />
            </CardBody>
          </Card>
        </div>
      </div>

      {pay && customer && <PaymentModal rentalId={rental.id} customerId={customer.id} defaultAmount={Math.max(0, balance)} onClose={() => setPay(false)} onSaved={() => { setPay(false); toast.success('Payment recorded'); }} />}
      {followup && customer && <FollowupModal rentalId={rental.id} reminderId={d.reminders[0]?.id ?? null} customerId={customer.id} onClose={() => setFollowup(false)} onSaved={() => { setFollowup(false); toast.success('Follow-up saved'); }} />}
      {addItems && <AddItemsModal rentalId={rental.id} rentalNo={rental.rental_no} onClose={() => setAddItems(false)} />}
      {editRental && <EditRentalModal d={d} onClose={() => setEditRental(false)} />}
      {doc === 'invoice' && <DocumentModal title="Invoice" onClose={() => setDoc(null)}><Invoice d={d} /></DocumentModal>}
      {doc === 'handover' && <DocumentModal title={d.settings?.issue_document_title ?? 'Issue Document'} onClose={() => setDoc(null)}><HandoverNote d={d} /></DocumentModal>}
      {doc === 'final' && finalBreakdown && <DocumentModal title={d.settings?.final_invoice_title ?? 'Final Invoice'} onClose={() => setDoc(null)}><FinalInvoice d={d} breakdown={finalBreakdown} /></DocumentModal>}
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return <div className={`flex justify-between ${bold ? 'font-semibold text-slate-800' : 'text-slate-600'}`}><span className="text-slate-400">{label}</span><span>{value}</span></div>;
}
