import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Button, Card, CardBody, EmptyState, Input, PageHeader } from '@/components/ui';
import { CustomerForm } from './CustomerForm';
import { maskId } from '@/lib/money';
import type { Customer } from '@/domain/types';

export function CustomersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);

  const customers = useLiveQuery(async () => {
    const all = await db.customers.toArray();
    const term = q.trim().toLowerCase();
    return all
      .filter((c) => (term ? term.split(/\s+/).every((t) => c.search_blob.includes(t)) : true))
      .sort((a, b) => (b.created_at).localeCompare(a.created_at));
  }, [q]);

  return (
    <div>
      <PageHeader
        title="Customers"
        actions={can('customers.manage') && <Button onClick={() => setCreating(true)}>+ New Customer</Button>}
      />
      <Card className="mb-4">
        <CardBody><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, phone, NIC, customer no…" /></CardBody>
      </Card>

      {customers && customers.length === 0 ? (
        <EmptyState title="No customers yet" hint="Create your first customer to start renting." />
      ) : (
        <>
        <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white sm:block">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">No.</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers?.map((c: Customer) => (
                <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/customers/${c.id}`)}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{c.company_name || c.full_name}</div>
                    {c.company_name && c.full_name && <div className="text-xs text-slate-400">{c.full_name}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.primary_phone}</td>
                  <td className="px-4 py-3 text-slate-500">{c.id_number ? `${c.id_type}: ${maskId(c.id_number)}` : '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{c.customer_no}</td>
                  <td className="px-4 py-3"><Badge color={c.account_status === 'ACTIVE' ? 'green' : 'slate'}>{c.account_status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="space-y-2 sm:hidden">
          {customers?.map((c: Customer) => (
            <button key={c.id} onClick={() => navigate(`/customers/${c.id}`)} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left">
              <div className="min-w-0">
                <div className="truncate font-medium text-slate-800">{c.company_name || c.full_name}</div>
                <div className="text-sm text-slate-500">{c.primary_phone}</div>
                <div className="text-xs text-slate-400">{c.customer_no}{c.id_number ? ` · ${c.id_type}: ${maskId(c.id_number)}` : ''}</div>
              </div>
              <Badge color={c.account_status === 'ACTIVE' ? 'green' : 'slate'}>{c.account_status}</Badge>
            </button>
          ))}
        </div>
        </>
      )}

      {creating && (
        <CustomerForm customer={null} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); navigate(`/customers/${id}`); }} />
      )}

      <p className="mt-4 text-xs text-slate-400">
        Tip: open a customer to see full rental history. Start a rental from <Link className="text-brand-600" to="/rentals/new">New Rental</Link>.
      </p>
    </div>
  );
}
