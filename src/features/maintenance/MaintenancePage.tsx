import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Card, CardBody, EmptyState, PageHeader, Select } from '@/components/ui';
import { moveAsset, moveBulk } from '@/services/inventoryService';
import { now } from '@/lib/ids';
import { fmtDate } from '@/lib/dates';
import type { Item, MaintenanceRecord, MaintenanceStatus } from '@/domain/types';

const STATUSES: MaintenanceStatus[] = ['REPORTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

export function MaintenancePage() {
  const { user } = useAuth();
  const data = useLiveQuery(async () => {
    const records = await db.maintenance_records.reverse().sortBy('created_at');
    const items = await db.items.toArray();
    const imap = Object.fromEntries(items.map((i) => [i.id, i])) as Record<string, Item>;
    return { records, imap };
  }, []);

  if (!data) return <p className="text-sm text-slate-400">Loading…</p>;

  // On completion, return the unit from MAINTENANCE back to AVAILABLE (§38/§8).
  async function updateStatus(rec: MaintenanceRecord, status: MaintenanceStatus) {
    await db.maintenance_records.update(rec.id, {
      status,
      started_at: status === 'IN_PROGRESS' && !rec.started_at ? now() : rec.started_at,
      completed_at: status === 'COMPLETED' ? now() : rec.completed_at,
    });
    if (status === 'COMPLETED') {
      const ctx = { userId: user?.id ?? null, notes: `Maintenance ${rec.maintenance_no} completed` };
      if (rec.asset_id) {
        const asset = await db.inventory_assets.get(rec.asset_id);
        if (asset && asset.status === 'MAINTENANCE') await moveAsset(rec.asset_id, 'AVAILABLE', 'FROM_MAINTENANCE', ctx);
      } else {
        const stock = await db.inventory_stock.get(rec.item_id);
        if (stock && stock.maintenance > 0) await moveBulk(rec.item_id, 'maintenance', 'available', 1, 'FROM_MAINTENANCE', ctx);
      }
    }
  }

  return (
    <div>
      <PageHeader title="Maintenance" subtitle="Equipment under repair cannot be rented" />
      {data.records.length === 0 ? (
        <EmptyState title="No maintenance records" hint="Items returned as damaged or needing maintenance appear here." />
      ) : (
        <div className="space-y-2">
          {data.records.map((rec: MaintenanceRecord) => {
            const item = data.imap[rec.item_id];
            return (
              <Card key={rec.id}>
                <CardBody className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{rec.maintenance_no}</span>
                      <Badge color={rec.status === 'COMPLETED' ? 'green' : rec.status === 'IN_PROGRESS' ? 'amber' : 'slate'}>{rec.status.replace(/_/g, ' ')}</Badge>
                    </div>
                    <div className="text-sm font-medium text-slate-800">{item ? `${item.name_en} · ${item.name_si}` : rec.item_id}</div>
                    <div className="text-xs text-slate-500">{rec.problem || '—'} · reported {fmtDate(rec.created_at)}</div>
                  </div>
                  <Select className="max-w-[180px]" value={rec.status} onChange={(e) => updateStatus(rec, e.target.value as MaintenanceStatus)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
                  </Select>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
