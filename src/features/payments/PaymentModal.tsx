import { useState } from 'react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/authStore';
import { addPayment } from '@/services/paymentService';
import type { PaymentKind, PaymentMethod } from '@/domain/types';

export function PaymentModal({
  rentalId, customerId, defaultAmount = 0, onClose, onSaved,
}: {
  rentalId: string;
  customerId: string;
  defaultAmount?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [amount, setAmount] = useState(defaultAmount);
  const [kind, setKind] = useState<PaymentKind>('SETTLEMENT');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (amount <= 0) return;
    setBusy(true);
    await addPayment({ rentalId, customerId, kind, amount, method, reference, notes, userId: user?.id ?? null });
    setBusy(false);
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title="Record Payment">
      <div className="space-y-3">
        <Field label="Amount (Rs.)" required><Input type="number" value={amount} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)} autoFocus /></Field>
        <Field label="Type">
          <Select value={kind} onChange={(e) => setKind(e.target.value as PaymentKind)}>
            <option value="SETTLEMENT">Settlement</option>
            <option value="ADVANCE">Advance</option>
            <option value="REFUND">Refund</option>
          </Select>
        </Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {['CASH', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>)}
          </Select>
        </Field>
        <Field label="Reference"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        <Field label="Notes"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || amount <= 0}>Save Payment</Button>
        </div>
      </div>
    </Modal>
  );
}
