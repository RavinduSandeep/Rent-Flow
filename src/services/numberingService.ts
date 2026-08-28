import { db } from '@/db/database';
import type { DocumentSequence } from '@/domain/types';

// Concurrency-safe document numbering (§58). Runs inside a Dexie readwrite transaction
// so two rapid checkouts can never mint the same number. The prefix rows are created by
// the seed; unknown prefixes are created on demand.
export async function nextNumber(prefix: string, padding = 6): Promise<string> {
  return db.transaction('rw', db.document_sequences, async () => {
    let seq = await db.document_sequences.get(prefix);
    if (!seq) {
      seq = { id: prefix, prefix, next_value: 1, padding };
    }
    const value = seq.next_value;
    seq.next_value = value + 1;
    await db.document_sequences.put(seq);
    return `${prefix}-${String(value).padStart(seq.padding ?? padding, '0')}`;
  });
}

// Version that participates in an already-open transaction (must include document_sequences).
export async function nextNumberTx(prefix: string, padding = 6): Promise<string> {
  let seq: DocumentSequence | undefined = await db.document_sequences.get(prefix);
  if (!seq) seq = { id: prefix, prefix, next_value: 1, padding };
  const value = seq.next_value;
  seq.next_value = value + 1;
  await db.document_sequences.put(seq);
  return `${prefix}-${String(value).padStart(seq.padding ?? padding, '0')}`;
}
