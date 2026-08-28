import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';

// Store binary blobs (ID scans, damage/return photos) privately in IndexedDB.
// They are never exposed via a public URL (§10/§53); the UI creates short-lived
// object URLs on demand.
export async function saveAttachment(blob: Blob, label: string): Promise<string> {
  const id = uuid();
  await db.attachments.add({ id, blob, mime: blob.type || 'image/jpeg', label, created_at: now() });
  return id;
}

export async function attachmentObjectURL(id: string): Promise<string | null> {
  const att = await db.attachments.get(id);
  if (!att) return null;
  return URL.createObjectURL(att.blob);
}
