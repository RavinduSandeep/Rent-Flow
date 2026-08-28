import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { Badge, Button } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { fmtDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { TYPE_META, type CalEvent } from './useCalendarEvents';

// Right-side detail panel for a calendar event (§46). Full-screen sheet on mobile.
export function CalendarEventDrawer({ event, onClose }: { event: CalEvent; onClose: () => void }) {
  const navigate = useNavigate();
  const meta = TYPE_META[event.type];

  const data = useLiveQuery(async () => {
    if (!event.rental_id) return null;
    const rental = await db.rentals.get(event.rental_id);
    if (!rental) return null;
    const items = await db.rental_items.where('rental_id').equals(event.rental_id).toArray();
    const customer = await db.customers.get(rental.customer_id);
    const payments = await db.payments.where('rental_id').equals(event.rental_id).toArray();
    const paid = payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);
    const outstanding = items.reduce((s, i) => s + (i.quantity - i.returned_quantity), 0);
    const outstandingItems = items.map((i) => ({ name_en: i.name_en, name_si: i.name_si, out: i.quantity - i.returned_quantity })).filter((i) => i.out > 0);
    return { rental, customer, outstanding, outstandingItems, balance: rental.total - paid };
  }, [event.rental_id]);

  const go = (to: string) => { onClose(); navigate(to); };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-900/40" />
      <div className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className={`grid h-7 w-7 place-items-center rounded-full text-sm ${meta.chip}`}>{meta.icon}</span>
            <div>
              <div className="text-sm font-semibold text-slate-800">{meta.label}</div>
              <div className="text-xs text-slate-400">{fmtDateTime(event.at)}</div>
            </div>
          </div>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">✕</button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          <div>
            <div className="text-base font-semibold text-slate-800">{event.title}</div>
            <div className="text-slate-500">{event.subtitle}</div>
          </div>

          {data?.customer && (
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="font-medium text-slate-700">{data.customer.company_name || data.customer.full_name}</div>
              <div className="text-slate-500">{data.customer.primary_phone}</div>
              {data.rental && (
                <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>Balance: {formatMoney(data.balance)}</span>
                  <span>{data.outstanding} outstanding</span>
                </div>
              )}
            </div>
          )}

          {data && data.outstandingItems.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Outstanding items</p>
              <div className="space-y-1">
                {data.outstandingItems.map((it, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="font-semibold text-amber-600">{it.out}×</span>
                    <ItemName en={it.name_en} si={it.name_si} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {event.type === 'OVERDUE' && <Badge color="red">Overdue</Badge>}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 p-3">
          {data?.customer?.primary_phone && (
            <a href={`tel:${data.customer.primary_phone}`}><Button variant="secondary" className="w-full">📞 Call</Button></a>
          )}
          {event.rental_id && <Button variant="secondary" className="w-full" onClick={() => go(`/rentals/${event.rental_id}`)}>Open Rental</Button>}
          {event.rental_id && data && data.outstanding > 0 && <Button className="w-full" onClick={() => go(`/returns/${event.rental_id}`)}>Process Return</Button>}
          {event.customer_id && <Button variant="ghost" className="w-full" onClick={() => go(`/customers/${event.customer_id}`)}>Open Customer</Button>}
          {event.reservation_id && <Button variant="secondary" className="w-full" onClick={() => go('/reservations')}>Reservations</Button>}
          {event.type === 'MAINTENANCE' && <Button variant="secondary" className="w-full" onClick={() => go('/maintenance')}>Maintenance</Button>}
        </div>
      </div>
    </div>
  );
}
