import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { useReminders } from '@/features/reminders/useReminders';
import { Badge, Button, Card, CardBody, PageHeader } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { ReminderBadge } from '@/components/StatusBadges';
import { formatMoney } from '@/lib/money';
import { fmtDate, isSameDayAsToday } from '@/lib/dates';

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const reminders = useReminders();

  const stock = useLiveQuery(async () => {
    const rows = await db.inventory_stock.toArray();
    return rows.reduce(
      (acc, s) => {
        acc.total += s.total; acc.available += s.available; acc.rented += s.rented;
        acc.reserved += s.reserved; acc.maintenance += s.maintenance; acc.damaged += s.damaged; acc.lost += s.lost;
        return acc;
      },
      { total: 0, available: 0, rented: 0, reserved: 0, maintenance: 0, damaged: 0, lost: 0 },
    );
  }, []);

  const finance = useLiveQuery(async () => {
    const payments = await db.payments.toArray();
    const today = payments.filter((p) => isSameDayAsToday(p.created_at));
    const revenueToday = today.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
    const now = new Date();
    const monthRevenue = payments
      .filter((p) => { const d = new Date(p.created_at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
      .reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
    const deposits = await db.security_deposits.toArray();
    const depositsHeld = deposits.filter((d) => d.status === 'HELD' || d.status === 'PARTIALLY_REFUNDED').reduce((s, d) => s + d.amount_held, 0);
    return { revenueToday, monthRevenue, depositsHeld };
  }, []);

  const rentalCounts = useLiveQuery(async () => {
    const rentals = await db.rentals.toArray();
    const active = rentals.filter((r) => r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED');
    return { active: active.length };
  }, []);

  const overdue = (reminders ?? []).filter((r) => r.display === 'OVERDUE');
  const dueToday = (reminders ?? []).filter((r) => r.display === 'DUE_TODAY' || (r.display === 'ACTIVE' && isSameDayAsToday(r.rental.expected_return_at)));
  const activeReminders = (reminders ?? []).filter((r) => ['OVERDUE', 'DUE_TODAY', 'ACTIVE', 'CONTACTED'].includes(r.display));

  const cards = [
    { label: 'Total Inventory', value: stock?.total ?? 0, color: 'slate' },
    { label: 'Available', value: stock?.available ?? 0, color: 'green' },
    { label: 'Rented', value: stock?.rented ?? 0, color: 'blue' },
    { label: 'Reserved', value: stock?.reserved ?? 0, color: 'purple' },
    { label: 'Maintenance', value: stock?.maintenance ?? 0, color: 'amber' },
    { label: 'Damaged', value: stock?.damaged ?? 0, color: 'red' },
    { label: 'Active Rentals', value: rentalCounts?.active ?? 0, color: 'blue' },
    { label: 'Returns Due Today', value: dueToday.length, color: 'amber' },
    { label: 'Overdue Rentals', value: overdue.length, color: 'red' },
    { label: 'Active Reminders', value: activeReminders.length, color: 'orange' },
    { label: "Today's Revenue", value: formatMoney(finance?.revenueToday ?? 0), color: 'green' },
    { label: 'Deposits Held', value: formatMoney(finance?.depositsHeld ?? 0), color: 'slate' },
  ];

  return (
    <div>
      <PageHeader title={`Welcome, ${user?.full_name.split(' ')[0]}`} subtitle="Rental business at a glance" />

      {/* Two primary actions — the most common counter tasks (§21) */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {can('rentals.create') && (
          <button
            onClick={() => navigate('/rentals/new')}
            className="flex items-center gap-4 rounded-2xl bg-brand-600 p-5 text-left text-white shadow-sm transition-transform hover:scale-[1.01] hover:bg-brand-700"
          >
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-white/20 text-2xl">＋</span>
            <span>
              <span className="block text-lg font-semibold">RENT ITEMS</span>
              <span className="block text-sm text-white/80">Start a new rental checkout</span>
            </span>
          </button>
        )}
        {can('returns.process') && (
          <button
            onClick={() => navigate('/returns')}
            className="flex items-center gap-4 rounded-2xl bg-emerald-600 p-5 text-left text-white shadow-sm transition-transform hover:scale-[1.01] hover:bg-emerald-700"
          >
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-white/20 text-2xl">↓</span>
            <span>
              <span className="block text-lg font-semibold">RECEIVE ITEMS</span>
              <span className="block text-sm text-white/80">Process an equipment return</span>
            </span>
          </button>
        )}
      </div>

      {/* Secondary shortcuts (§22) */}
      <div className="mb-5 flex flex-wrap gap-2">
        {can('reservations.manage') && <Button variant="secondary" onClick={() => navigate('/reservations')}>New Reservation</Button>}
        {can('customers.manage') && <Button variant="secondary" onClick={() => navigate('/customers')}>New Customer</Button>}
        {can('inventory.view') && <Button variant="secondary" onClick={() => navigate('/inventory')}>Inventory</Button>}
        {can('payments.view') && <Button variant="secondary" onClick={() => navigate('/payments')}>Payments</Button>}
        <Button variant="secondary" onClick={() => navigate('/reminders')}>Reminders</Button>
        {can('maintenance.manage') && <Button variant="secondary" onClick={() => navigate('/maintenance')}>Maintenance</Button>}
        {can('reports.view') && <Button variant="secondary" onClick={() => navigate('/analytics')}>Analytics</Button>}
        <Button variant="secondary" onClick={() => navigate('/scan')}>Scan</Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardBody>
              <p className="text-xs uppercase tracking-wide text-slate-400">{c.label}</p>
              <p className="mt-1 text-2xl font-semibold text-slate-800">{c.value}</p>
            </CardBody>
          </Card>
        ))}
      </div>

      {/* Return / Reminder center (§24) */}
      <Card>
        <CardBody>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">Return / Reminder Center</h3>
            <Button variant="ghost" onClick={() => navigate('/reminders')}>Open all →</Button>
          </div>
          {activeReminders.length === 0 ? (
            <p className="text-sm text-slate-400">Nothing needs attention right now. 🎉</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeReminders.slice(0, 6).map((r) => (
                <div key={r.reminder.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <ReminderBadge display={r.display} />
                      <span className="truncate font-medium text-slate-800">{r.customer?.company_name || r.customer?.full_name}</span>
                      <span className="text-xs text-slate-400">{r.customer?.primary_phone}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                      {r.outstandingItems.slice(0, 3).map((it, i) => (
                        <span key={i} className="inline-flex items-center gap-1">
                          <b className="text-amber-600">{it.outstanding}×</b>
                          <ItemName en={it.name_en} si={it.name_si} className="!inline" />
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Due {fmtDate(r.rental.expected_return_at)}</span>
                    {r.balance > 0 && <Badge color="slate">{formatMoney(r.balance)}</Badge>}
                    <Button variant="secondary" onClick={() => navigate(`/rentals/${r.rental.id}`)}>Open</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
