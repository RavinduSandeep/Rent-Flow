import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Button, Card, CardBody, EmptyState, Input, PageHeader, Select } from '@/components/ui';
import { RentalStatusBadge } from '@/components/StatusBadges';
import { fmtDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { Rental, RentalStatus, Customer } from '@/domain/types';

const FILTERS: (RentalStatus | 'ALL' | 'OPEN')[] = ['OPEN', 'ALL', 'CHECKED_OUT', 'PARTIALLY_RETURNED', 'RETURNED', 'CLOSED', 'CANCELLED'];

export function RentalsPage() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('OPEN');
  const [q, setQ] = useState('');

  const rentals = useLiveQuery(async () => {
    const all = await db.rentals.reverse().sortBy('created_at');
    return all.filter((r) => {
      if (filter === 'OPEN') return r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED';
      if (filter === 'ALL') return true;
      return r.status === filter;
    });
  }, [filter]);

  const customers = useLiveQuery(async () => {
    const rows = await db.customers.toArray();
    return Object.fromEntries(rows.map((c) => [c.id, c])) as Record<string, Customer>;
  }, []);

  const term = q.trim().toLowerCase();
  const filtered = (rentals ?? []).filter((r) => {
    if (!term) return true;
    const c = customers?.[r.customer_id];
    return (
      r.rental_no.toLowerCase().includes(term) ||
      (c && (c.company_name || c.full_name).toLowerCase().includes(term)) ||
      (c && c.primary_phone.includes(term))
    );
  });

  return (
    <div>
      <PageHeader
        title="Rentals"
        actions={can('rentals.create') && <Button onClick={() => navigate('/rentals/new')}>+ New Rental</Button>}
      />
      <Card className="mb-4">
        <CardBody className="flex flex-wrap gap-3">
          <Input className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search rental no, customer, phone…" />
          <Select className="max-w-[200px]" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            {FILTERS.map((f) => <option key={f} value={f}>{f.replace(/_/g, ' ')}</option>)}
          </Select>
        </CardBody>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState title="No rentals" hint="Create a new rental to get started." />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white sm:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Rental</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Return by</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r: Rental) => {
                  const c = customers?.[r.customer_id];
                  return (
                    <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/rentals/${r.id}`)}>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.rental_no}</td>
                      <td className="px-4 py-3">{c ? c.company_name || c.full_name : '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{fmtDate(r.expected_return_at)}</td>
                      <td className="px-4 py-3 text-right">{formatMoney(r.total)}</td>
                      <td className="px-4 py-3"><RentalStatusBadge status={r.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-2 sm:hidden">
            {filtered.map((r: Rental) => {
              const c = customers?.[r.customer_id];
              return (
                <button key={r.id} onClick={() => navigate(`/rentals/${r.id}`)} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{r.rental_no}</span>
                      <RentalStatusBadge status={r.status} />
                    </div>
                    <div className="truncate font-medium text-slate-800">{c ? c.company_name || c.full_name : '—'}</div>
                    <div className="text-xs text-slate-400">Return by {fmtDate(r.expected_return_at)}</div>
                  </div>
                  <div className="ml-2 text-right text-sm font-medium text-slate-700">{formatMoney(r.total)}</div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
