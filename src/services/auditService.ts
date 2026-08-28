import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';

// Append-only audit trail (§52). Important actions call this.
export async function audit(params: {
  userId: string | null;
  action: string;
  entity: string;
  recordId: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  reason?: string;
}): Promise<void> {
  await db.audit_logs.add({
    id: uuid(),
    user_id: params.userId,
    action: params.action,
    entity: params.entity,
    record_id: params.recordId,
    old_values: params.oldValues ?? null,
    new_values: params.newValues ?? null,
    reason: params.reason ?? '',
    created_at: now(),
  });
}
