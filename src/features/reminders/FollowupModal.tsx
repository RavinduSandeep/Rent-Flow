import { useState } from 'react';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useAuth } from '@/features/auth/authStore';
import { addFollowup } from '@/services/reminderService';
import { combineDateTime } from '@/lib/dates';
import type { ContactMethod } from '@/domain/types';

// Record a customer contact and optionally schedule the next follow-up (§20).
export function FollowupModal({
  rentalId, reminderId, customerId, onClose, onSaved,
}: {
  rentalId: string;
  reminderId: string | null;
  customerId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [method, setMethod] = useState<ContactMethod>('PHONE_CALL');
  const [notes, setNotes] = useState('');
  const [outcome, setOutcome] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('09:00');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    await addFollowup({
      rentalId,
      reminderId,
      customerId,
      method,
      outcome,
      notes,
      nextFollowupAt: nextDate ? combineDateTime(nextDate, nextTime) : null,
      userId: user?.id ?? null,
    });
    setBusy(false);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title="Record Contact / Follow-up">
      <div className="space-y-3">
        <Field label="Contact Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as ContactMethod)}>
            {['PHONE_CALL', 'WHATSAPP', 'SMS', 'EMAIL', 'IN_PERSON', 'OTHER'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
          </Select>
        </Field>
        <Field label="Notes" hint="What did the customer say?"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Field label="Outcome"><Input value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="e.g. Will return tomorrow" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Next Follow-up Date" hint="Optional — reschedules the reminder"><Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></Field>
          <Field label="Time"><Input type="time" value={nextTime} onChange={(e) => setNextTime(e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Save</Button>
        </div>
      </div>
    </Modal>
  );
}
