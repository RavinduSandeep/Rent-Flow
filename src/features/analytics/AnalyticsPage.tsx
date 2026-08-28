import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear,
} from 'date-fns';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, Legend,
} from 'recharts';
import { Badge, Card, CardBody, EmptyState, Input, PageHeader, Select } from '@/components/ui';
import { downloadCsv } from '@/lib/csv';
import { formatMoney } from '@/lib/money';
import {
  revenueSummary, itemPerformance, accountsReceivable, customerScores, revenueTimeseries, categoryEarnings, type DateRange,
} from '@/services/analyticsService';

const CAT_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#db2777', '#65a30d'];
type SortKey = 'revenue' | 'rentals' | 'utilization' | 'name';

type RangeKey = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';

function rangeFor(key: RangeKey): DateRange {
  const now = new Date();
  const iso = (d: Date) => d.toISOString();
  switch (key) {
    case 'TODAY': return { start: iso(startOfDay(now)), end: iso(endOfDay(now)) };
    case 'WEEK': return { start: iso(startOfWeek(now)), end: iso(endOfWeek(now)) };
    case 'MONTH': return { start: iso(startOfMonth(now)), end: iso(endOfMonth(now)) };
    case 'YEAR': return { start: iso(startOfYear(now)), end: iso(endOfYear(now)) };
    case 'ALL': default: return { start: '0000', end: '9999' };
  }
}

export function AnalyticsPage() {
  const navigate = useNavigate();
  const [rangeKey, setRangeKey] = useState<RangeKey>('MONTH');
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);

  const summary = useLiveQuery(() => revenueSummary(range), [range]);
  const items = useLiveQuery(() => itemPerformance(range), [range]);
  const receivables = useLiveQuery(() => accountsReceivable(), []);
  const scores = useLiveQuery(() => customerScores(), []);
  const trend = useLiveQuery(() => revenueTimeseries(range), [range]);
  const categories = useLiveQuery(() => categoryEarnings(range), [range]);

  // Interactive filters for the item performance table (§26).
  const [itemSearch, setItemSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('revenue');
  const [catFilter, setCatFilter] = useState<string>('ALL');

  const filteredItems = useMemo(() => {
    let list = [...(items ?? [])];
    const term = itemSearch.trim().toLowerCase();
    if (term) list = list.filter((i) => `${i.name_en} ${i.name_si} ${i.sku}`.toLowerCase().includes(term));
    if (catFilter !== 'ALL') list = list.filter((i) => (i.category_id ?? 'none') === catFilter);
    list.sort((a, b) =>
      sortBy === 'revenue' ? b.realizedRevenue - a.realizedRevenue
        : sortBy === 'rentals' ? b.rentals - a.rentals
          : sortBy === 'utilization' ? b.utilization - a.utilization
            : a.name_en.localeCompare(b.name_en),
    );
    return list;
  }, [items, itemSearch, sortBy, catFilter]);

  const maxRevenue = Math.max(1, ...filteredItems.map((i) => i.realizedRevenue));

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Business intelligence"
        actions={
          <Select className="max-w-[160px]" value={rangeKey} onChange={(e) => setRangeKey(e.target.value as RangeKey)}>
            <option value="TODAY">Today</option>
            <option value="WEEK">This Week</option>
            <option value="MONTH">This Month</option>
            <option value="YEAR">This Year</option>
            <option value="ALL">All Time</option>
          </Select>
        }
      />

      {/* Revenue summary (§24/§66) */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="Payments Received" value={formatMoney(summary?.received ?? 0)} hint="Cash in for period" />
        <Metric label="Rental Realized" value={formatMoney(summary?.rentalRealized ?? 0)} hint="Earned on returns" />
        <Metric label="Damage Recovered" value={formatMoney(summary?.damageRecovered ?? 0)} />
        <Metric label="Deposits Held" value={formatMoney(summary?.depositsHeld ?? 0)} hint="Not revenue" />
        <Metric label="Outstanding" value={formatMoney(summary?.outstandingReceivable ?? 0)} accent="red" />
      </div>

      {/* Interactive charts (§28/§29/§30) */}
      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">Revenue Trend</h3>
            {(trend ?? []).length === 0 ? (
              <div className="grid h-56 place-items-center text-sm text-slate-400">No revenue in this period.</div>
            ) : (
              <ResponsiveContainer width="100%" height={224}>
                <AreaChart data={trend} margin={{ top: 5, right: 10, bottom: 0, left: -10 }}>
                  <defs>
                    <linearGradient id="gRecv" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} /><stop offset="95%" stopColor="#2563eb" stopOpacity={0} /></linearGradient>
                    <linearGradient id="gReal" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#059669" stopOpacity={0.35} /><stop offset="95%" stopColor="#059669" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => String(v).slice(5)} />
                  <YAxis tick={{ fontSize: 11 }} width={54} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                  <Tooltip formatter={(v: number) => formatMoney(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="received" name="Payments received" stroke="#2563eb" fill="url(#gRecv)" strokeWidth={2} />
                  <Area type="monotone" dataKey="realized" name="Rental realized" stroke="#059669" fill="url(#gReal)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">Earnings by Category</h3>
            {(categories ?? []).length === 0 ? (
              <div className="grid h-56 place-items-center text-sm text-slate-400">No category revenue yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height={224}>
                <BarChart data={categories} layout="vertical" margin={{ top: 5, right: 10, bottom: 0, left: 10 }}>
                  <XAxis type="number" hide tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                  <YAxis type="category" dataKey="name_en" tick={{ fontSize: 11 }} width={90} />
                  <Tooltip formatter={(v: number) => formatMoney(v)} />
                  <Bar dataKey="revenue" name="Revenue" radius={[0, 4, 4, 0]}>
                    {(categories ?? []).map((_, i) => <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Item performance (§25/§26) */}
        <Card className="lg:col-span-2">
          <CardBody>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-700">Equipment Performance</h3>
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-8 w-40 py-1 text-xs" value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} placeholder="Filter items…" />
                <Select className="h-8 w-32 py-1 text-xs" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                  <option value="ALL">All categories</option>
                  {(categories ?? []).map((c) => <option key={c.category_id ?? 'none'} value={c.category_id ?? 'none'}>{c.name_en}</option>)}
                </Select>
                <Select className="h-8 w-28 py-1 text-xs" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)}>
                  <option value="revenue">Revenue</option>
                  <option value="rentals">Rentals</option>
                  <option value="utilization">Utilization</option>
                  <option value="name">Name</option>
                </Select>
                <button className="text-xs text-brand-600" onClick={() => downloadCsv('item-performance.csv', filteredItems.map((i) => ({
                  Code: i.sku, English: i.name_en, Sinhala: i.name_si, Rentals: i.rentals, Revenue: i.realizedRevenue,
                  Damage: i.damageCost, Rented: i.currentRented, Available: i.available, 'Util%': i.utilization,
                })))}>Export CSV</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-400">
                  <tr><th className="py-1">Item</th><th className="py-1 text-right">Rentals</th><th className="py-1">Revenue</th><th className="py-1 text-right">Util%</th><th className="py-1 text-right">Rented</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.slice(0, 15).map((i) => (
                    <tr key={i.item_id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate('/inventory')}>
                      <td className="py-2">
                        <div className="font-medium text-slate-800">{i.name_en}</div>
                        <div className="si text-xs text-slate-400">{i.name_si}</div>
                      </td>
                      <td className="py-2 text-right">{i.rentals}</td>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded bg-slate-100">
                            <div className="h-full bg-brand-500" style={{ width: `${(i.realizedRevenue / maxRevenue) * 100}%` }} />
                          </div>
                          <span className="text-xs text-slate-600">{formatMoney(i.realizedRevenue)}</span>
                        </div>
                      </td>
                      <td className="py-2 text-right">{i.utilization}%</td>
                      <td className="py-2 text-right">{i.currentRented}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>

        {/* Customer reliability (§35–§37/§68) */}
        <Card>
          <CardBody>
            <h3 className="mb-2 text-sm font-semibold text-slate-700">Customer Reliability</h3>
            {(scores ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">No customer activity yet.</p>
            ) : (
              <ul className="space-y-2">
                {(scores ?? []).slice(0, 8).map((c) => (
                  <li key={c.customer_id} className="flex items-center justify-between rounded border border-slate-100 p-2 text-sm">
                    <button className="text-left" onClick={() => navigate(`/customers/${c.customer_id}`)}>
                      <div className="font-medium text-slate-800">{c.name}</div>
                      <div className="text-xs text-slate-400">{c.rentals} rentals · {c.lateReturns} late · {formatMoney(c.lifetimeRevenue)}</div>
                    </button>
                    <Badge color={c.band === 'LOW' ? 'green' : c.band === 'MEDIUM' ? 'amber' : 'red'}>{c.band} · {c.score}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-slate-400">Score = base + on-time + repeat − late − unpaid − damage − lost. Transparent & configurable.</p>
          </CardBody>
        </Card>
      </div>

      {/* Accounts receivable (§39/§40) */}
      <Card className="mt-4">
        <CardBody>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Accounts Receivable — money to be received</h3>
          {(receivables ?? []).length === 0 ? (
            <EmptyState title="Nothing outstanding" hint="All rentals are settled." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-slate-400">
                  <tr><th className="py-1">Customer</th><th className="py-1">Rental</th><th className="py-1 text-right">Total</th><th className="py-1 text-right">Paid</th><th className="py-1 text-right">Outstanding</th><th className="py-1 text-right">Overdue</th><th className="py-1"></th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(receivables ?? []).slice(0, 15).map((r) => (
                    <tr key={r.rental_id}>
                      <td className="py-2">{r.customer}<div className="text-xs text-slate-400">{r.phone}</div></td>
                      <td className="py-2 font-mono text-xs">{r.rental_no}</td>
                      <td className="py-2 text-right">{formatMoney(r.total)}</td>
                      <td className="py-2 text-right">{formatMoney(r.paid)}</td>
                      <td className="py-2 text-right font-medium text-red-600">{formatMoney(r.outstanding)}</td>
                      <td className="py-2 text-right">{r.daysOverdue > 0 ? `${r.daysOverdue}d` : '—'}</td>
                      <td className="py-2 text-right"><button className="text-xs text-brand-600" onClick={() => navigate(`/rentals/${r.rental_id}`)}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Missing & damaged (§32/§33) */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><CardBody>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Missing / Lost & Damaged Equipment</h3>
          {(items ?? []).filter((i) => i.damageCost > 0).length === 0 ? (
            <p className="text-sm text-slate-400">No damaged or lost equipment recorded.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {(items ?? []).filter((i) => i.damageCost > 0).map((i) => (
                <li key={i.item_id} className="flex justify-between">
                  <span>{i.name_en} <span className="si text-xs text-slate-400">{i.name_si}</span></span>
                  <span className="text-red-600">{formatMoney(i.damageCost)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody></Card>
        <Card><CardBody>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Top Earning Equipment</h3>
          <ul className="space-y-1 text-sm">
            {(items ?? []).slice(0, 6).map((i, idx) => (
              <li key={i.item_id} className="flex justify-between">
                <span className="text-slate-600">{idx + 1}. {i.name_en}</span>
                <span className="font-medium">{formatMoney(i.realizedRevenue)}</span>
              </li>
            ))}
          </ul>
        </CardBody></Card>
      </div>
    </div>
  );
}

function Metric({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
        <p className={`mt-1 text-lg font-semibold ${accent === 'red' ? 'text-red-600' : 'text-slate-800'}`}>{value}</p>
        {hint && <p className="text-[10px] text-slate-400">{hint}</p>}
      </CardBody>
    </Card>
  );
}
