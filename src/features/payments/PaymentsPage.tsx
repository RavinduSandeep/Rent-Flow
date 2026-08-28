import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '@/db/database';
import { Badge, Card, CardBody, EmptyState, PageHeader } from '@/components/ui';
import { fmtDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { Payment, Rental } from '@/domain/types';

export function PaymentsPage() {
  const data = useLiveQuery(async () => {
    const payments = await db.payments.reverse().sortBy('created_at');
    const rentals = await db.rentals.toArray();
    const rmap = Object.fromEntries(rentals.map((r) => [r.id, r])) as Record<string, Rental>;
    const deposits = await db.security_deposits.toArray();
    const held = deposits.filter((d) => d.status === 'HELD' || d.status === 'PARTIALLY_REFUNDED').reduce((s, d) => s + d.amount_held, 0);
    const received = payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
    return { payments, rmap, held, received };
  }, []);

  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;

  return (
    <div>
      <PageHeader title="Payments" subtitle="Payments & security deposits" />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card><CardBody><p className="text-xs uppercase text-slate-400">Total Received</p><p className="text-xl font-semibold">{formatMoney(data.received)}</p></CardBody></Card>
        <Card><CardBody><p className="text-xs uppercase text-slate-400">Deposits Held</p><p className="text-xl font-semibold">{formatMoney(data.held)}</p></CardBody></Card>
        <Card><CardBody><p className="text-xs uppercase text-slate-400">Transactions</p><p className="text-xl font-semibold">{data.payments.length}</p></CardBody></Card>
      </div>

      {data.payments.length === 0 ? (
        <EmptyState title="No payments yet" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Rental</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Amount</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.payments.map((p: Payment) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.payment_no}</td>
                  <td className="px-4 py-3"><Link className="text-brand-600" to={`/rentals/${p.rental_id}`}>{data.rmap[p.rental_id]?.rental_no ?? '—'}</Link></td>
                  <td className="px-4 py-3"><Badge color={p.kind === 'REFUND' ? 'red' : p.kind === 'ADVANCE' ? 'blue' : 'green'}>{p.kind}</Badge></td>
                  <td className="px-4 py-3 text-slate-600">{p.method.replace(/_/g, ' ')}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDateTime(p.created_at)}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatMoney(p.kind === 'REFUND' ? -p.amount : p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
