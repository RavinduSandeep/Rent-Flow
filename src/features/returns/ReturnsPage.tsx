import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { Badge, Button, Card, CardBody, EmptyState, Input, PageHeader } from '@/components/ui';
import { QrScanner } from '@/components/QrScanner';
import { fmtDate } from '@/lib/dates';
import type { Customer, Rental } from '@/domain/types';

// Landing for the return workflow (§34): find an open rental by number/customer/QR, then open it.
export function ReturnsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);

  const open = useLiveQuery(async () => {
    const rentals = await db.rentals.filter((r) => r.status === 'CHECKED_OUT' || r.status === 'PARTIALLY_RETURNED').toArray();
    const custs = await db.customers.toArray();
    const map = Object.fromEntries(custs.map((c) => [c.id, c])) as Record<string, Customer>;
    return rentals
      .map((r) => ({ r, c: map[r.customer_id] }))
      .sort((a, b) => a.r.expected_return_at.localeCompare(b.r.expected_return_at));
  }, []);

  const term = q.trim().toLowerCase();
  const filtered = (open ?? []).filter(({ r, c }) =>
    !term ||
    r.rental_no.toLowerCase().includes(term) ||
    (c && (c.company_name || c.full_name).toLowerCase().includes(term)) ||
    (c && c.primary_phone.includes(term)),
  );

  async function handleScan(text: string) {
    // Payload like RENTAL:RNT-000001 or an item/asset code — resolve to a rental.
    const rn = text.replace(/^RENTAL:/i, '').trim();
    const rental = await db.rentals.where('rental_no').equalsIgnoreCase(rn).first();
    if (rental) navigate(`/returns/${rental.id}`);
    else setQ(rn);
  }

  return (
    <div>
      <PageHeader title="Process Return" actions={<Button variant="secondary" onClick={() => setScan(true)}>Scan QR</Button>} />
      <Card className="mb-4"><CardBody><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search rental no, customer, phone…" /></CardBody></Card>

      {filtered.length === 0 ? (
        <EmptyState title="No open rentals" hint="Rentals with outstanding equipment appear here." />
      ) : (
        <div className="space-y-2">
          {filtered.map(({ r, c }: { r: Rental; c?: Customer }) => (
            <Card key={r.id}>
              <CardBody className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{r.rental_no}</span>
                    <Badge color={r.status === 'PARTIALLY_RETURNED' ? 'amber' : 'blue'}>{r.status.replace(/_/g, ' ')}</Badge>
                  </div>
                  <div className="text-sm font-medium text-slate-800">{c ? c.company_name || c.full_name : '—'}</div>
                  <div className="text-xs text-slate-400">Expected return: {fmtDate(r.expected_return_at)}</div>
                </div>
                <Button onClick={() => navigate(`/returns/${r.id}`)}>Open</Button>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
      <QrScanner open={scan} onClose={() => setScan(false)} onScan={handleScan} />
    </div>
  );
}
