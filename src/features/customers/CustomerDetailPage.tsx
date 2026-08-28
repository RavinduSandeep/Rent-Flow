import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Button, Card, CardBody, PageHeader } from '@/components/ui';
import { RentalStatusBadge } from '@/components/StatusBadges';
import { CustomerForm } from './CustomerForm';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { formatMoney, maskId } from '@/lib/money';
import type { Customer, Rental, Payment, RentalFollowup } from '@/domain/types';

export function CustomerDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);

  const customer = useLiveQuery(() => db.customers.get(id), [id]) as Customer | undefined;
  const rentals = useLiveQuery(() => db.rentals.where('customer_id').equals(id).reverse().sortBy('created_at'), [id]) as Rental[] | undefined;
  const payments = useLiveQuery(() => db.payments.where('customer_id').equals(id).toArray(), [id]) as Payment[] | undefined;
  const followups = useLiveQuery(() => db.rental_followups.where('customer_id').equals(id).reverse().sortBy('contacted_at'), [id]) as RentalFollowup[] | undefined;

  if (!customer) return <p className="text-sm text-slate-400">Loading…</p>;

  const totalPaid = (payments ?? []).reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
  const active = (rentals ?? []).filter((r) => r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED');

  return (
    <div>
      <PageHeader
        title={customer.company_name || customer.full_name}
        subtitle={`${customer.customer_no} · ${customer.customer_type}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/rentals/new', { state: { customerId: customer.id } })}>+ New Rental</Button>
            {can('customers.manage') && <Button onClick={() => setEditing(true)}>Edit</Button>}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardBody className="space-y-2 text-sm">
            <Row label="Phone" value={customer.primary_phone} />
            {customer.secondary_phone && <Row label="Alt Phone" value={customer.secondary_phone} />}
            {customer.whatsapp && <Row label="WhatsApp" value={customer.whatsapp} />}
            {customer.email && <Row label="Email" value={customer.email} />}
            <Row label="Address" value={customer.address || '—'} />
            <Row label="Site" value={customer.site_address || '—'} />
            <Row label="ID" value={customer.id_number ? `${customer.id_type}: ${can('customers.viewId') ? customer.id_number : maskId(customer.id_number)}` : '—'} />
            <Row label="Account" value={<Badge color={customer.account_status === 'ACTIVE' ? 'green' : 'slate'}>{customer.account_status}</Badge>} />
            <Row label="Total Paid" value={formatMoney(totalPaid)} />
            <Row label="Active Rentals" value={String(active.length)} />
          </CardBody>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardBody>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Rentals</h3>
              {rentals && rentals.length === 0 ? (
                <p className="text-sm text-slate-400">No rentals yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {rentals?.map((r) => (
                    <Link key={r.id} to={`/rentals/${r.id}`} className="flex items-center justify-between py-2 hover:bg-slate-50">
                      <div>
                        <span className="font-mono text-xs text-slate-500">{r.rental_no}</span>
                        <div className="text-xs text-slate-400">
                          {fmtDate(r.start_at)} → {fmtDate(r.expected_return_at)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-slate-600">{formatMoney(r.total)}</span>
                        <RentalStatusBadge status={r.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h3 className="mb-2 text-sm font-semibold text-slate-700">Contact / Follow-up History</h3>
              {followups && followups.length === 0 ? (
                <p className="text-sm text-slate-400">No contact recorded.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {followups?.map((f) => (
                    <li key={f.id} className="rounded border border-slate-100 bg-slate-50 p-2">
                      <div className="flex justify-between text-xs text-slate-400">
                        <span>{f.contact_method.replace(/_/g, ' ')}</span>
                        <span>{fmtDateTime(f.contacted_at)}</span>
                      </div>
                      <div className="text-slate-700">{f.notes || f.outcome || '—'}</div>
                      {f.next_followup_at && <div className="text-xs text-amber-600">Next follow-up: {fmtDateTime(f.next_followup_at)}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {editing && <CustomerForm customer={customer} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-slate-400">{label}</span>
      <span className="text-right text-slate-700">{value}</span>
    </div>
  );
}
