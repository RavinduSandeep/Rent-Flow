import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { Button, Card, CardBody, PageHeader, Select } from '@/components/ui';
import { downloadCsv } from '@/lib/csv';
import { formatMoney } from '@/lib/money';
import { fmtDate } from '@/lib/dates';

type ReportKey = 'inventory' | 'current_rentals' | 'overdue' | 'revenue_by_item';

export function ReportsPage() {
  const [report, setReport] = useState<ReportKey>('inventory');

  const rows = useLiveQuery(async () => {
    if (report === 'inventory') {
      const items = await db.items.toArray();
      const stocks = await db.inventory_stock.toArray();
      const smap = Object.fromEntries(stocks.map((s) => [s.item_id, s]));
      return items.map((i) => {
        const s = smap[i.id];
        return {
          Code: i.sku,
          'English Name': i.name_en,
          'Sinhala Name': i.name_si,
          Type: i.inventory_type,
          Total: s?.total ?? 0,
          Available: s?.available ?? 0,
          Rented: s?.rented ?? 0,
          Maintenance: s?.maintenance ?? 0,
          Damaged: s?.damaged ?? 0,
        };
      });
    }
    if (report === 'revenue_by_item') {
      const items = await db.rental_items.toArray();
      const agg = new Map<string, { en: string; si: string; qty: number; revenue: number }>();
      items.forEach((it) => {
        const cur = agg.get(it.item_id) ?? { en: it.name_en, si: it.name_si, qty: 0, revenue: 0 };
        cur.qty += it.quantity; cur.revenue += it.line_total;
        agg.set(it.item_id, cur);
      });
      return Array.from(agg.values())
        .sort((a, b) => b.revenue - a.revenue)
        .map((r) => ({ 'English Name': r.en, 'Sinhala Name': r.si, 'Times Rented (qty)': r.qty, Revenue: r.revenue }));
    }
    // current_rentals / overdue
    const rentals = await db.rentals.toArray();
    const customers = await db.customers.toArray();
    const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
    const nowIso = new Date().toISOString();
    return rentals
      .filter((r) => {
        const open = r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED';
        if (report === 'current_rentals') return open;
        return open && r.expected_return_at < nowIso;
      })
      .map((r) => ({
        Rental: r.rental_no,
        Customer: cmap[r.customer_id]?.company_name || cmap[r.customer_id]?.full_name || '—',
        Phone: cmap[r.customer_id]?.primary_phone ?? '',
        Start: fmtDate(r.start_at),
        'Expected Return': fmtDate(r.expected_return_at),
        Status: r.status,
        Total: r.total,
      }));
  }, [report]);

  const isMoney = (k: string) => k === 'Total' || k === 'Revenue';

  return (
    <div>
      <PageHeader
        title="Reports"
        actions={
          <div className="flex gap-2">
            <Select className="max-w-[220px]" value={report} onChange={(e) => setReport(e.target.value as ReportKey)}>
              <option value="inventory">Inventory Status</option>
              <option value="current_rentals">Current Rentals</option>
              <option value="overdue">Overdue Rentals</option>
              <option value="revenue_by_item">Revenue by Equipment</option>
            </Select>
            <Button variant="secondary" onClick={() => rows && downloadCsv(`${report}.csv`, rows)}>Export CSV</Button>
          </div>
        }
      />
      <Card>
        <CardBody className="overflow-x-auto">
          {!rows || rows.length === 0 ? (
            <p className="text-sm text-slate-400">No data for this report.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr>{Object.keys(rows[0]).map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={i}>
                    {Object.entries(r).map(([k, v]) => (
                      <td key={k} className={`px-3 py-2 ${k.includes('Sinhala') ? 'si' : ''}`}>
                        {isMoney(k) ? formatMoney(Number(v)) : String(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
