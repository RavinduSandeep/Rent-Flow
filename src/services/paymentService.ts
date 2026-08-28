import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { round2 } from '@/lib/money';
import { nextNumber } from './numberingService';
import { audit } from './auditService';
import type { PaymentKind, PaymentMethod, DepositTxnType, BusinessSettings } from '@/domain/types';

export interface FinanceSummary {
  total: number;
  paid: number; // advances + settlements (refunds subtracted)
  balance: number;
  depositHeld: number;
  depositRefunded: number;
}

export async function rentalFinance(rentalId: string): Promise<FinanceSummary> {
  const rental = await db.rentals.get(rentalId);
  const payments = await db.payments.where('rental_id').equals(rentalId).toArray();
  const deposits = await db.security_deposits.where('rental_id').equals(rentalId).toArray();
  const depTxns = await db.deposit_transactions.where('rental_id').equals(rentalId).toArray();

  const paid = round2(
    payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0),
  );
  const total = rental?.total ?? 0;
  const depositHeld = round2(deposits.reduce((s, d) => s + (d.status === 'REFUNDED' || d.status === 'FORFEITED' ? 0 : d.amount_held), 0));
  const depositRefunded = round2(
    depTxns.filter((t) => t.type === 'REFUND' || t.type === 'PARTIAL_REFUND').reduce((s, t) => s + t.amount, 0),
  );
  return { total, paid, balance: round2(total - paid), depositHeld, depositRefunded };
}

export async function addPayment(params: {
  rentalId: string;
  customerId: string;
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
  userId: string | null;
}): Promise<void> {
  const settings = (await db.settings.get('settings')) as BusinessSettings;
  const payNo = await nextNumber(settings?.prefix_payment ?? 'PAY');
  await db.payments.add({
    id: uuid(),
    payment_no: payNo,
    rental_id: params.rentalId,
    customer_id: params.customerId,
    kind: params.kind,
    amount: round2(params.amount),
    method: params.method,
    reference: params.reference,
    user_id: params.userId,
    notes: params.notes,
    created_at: now(),
  });
  await audit({
    userId: params.userId,
    action: 'PAYMENT_ADDED',
    entity: 'payments',
    recordId: payNo,
    newValues: { kind: params.kind, amount: params.amount },
  });
}

// Deposit settlement (§30): refund / partial / deduct / apply / forfeit.
export async function settleDeposit(params: {
  depositId: string;
  rentalId: string;
  type: DepositTxnType;
  amount: number;
  reason: string;
  userId: string | null;
}): Promise<void> {
  await db.transaction('rw', db.security_deposits, db.deposit_transactions, db.audit_logs, async () => {
    const dep = await db.security_deposits.get(params.depositId);
    if (!dep) throw new Error('Deposit not found');
    await db.deposit_transactions.add({
      id: uuid(),
      deposit_id: params.depositId,
      rental_id: params.rentalId,
      type: params.type,
      amount: round2(params.amount),
      reason: params.reason,
      user_id: params.userId,
      created_at: now(),
    });

    const status =
      params.type === 'REFUND'
        ? 'REFUNDED'
        : params.type === 'PARTIAL_REFUND'
          ? 'PARTIALLY_REFUNDED'
          : params.type === 'FORFEIT'
            ? 'FORFEITED'
            : params.type === 'APPLY_TO_BALANCE'
              ? 'APPLIED'
              : dep.status;
    dep.status = status as typeof dep.status;
    dep.updated_at = now();
    await db.security_deposits.put(dep);
    await audit({
      userId: params.userId,
      action: 'DEPOSIT_SETTLED',
      entity: 'security_deposits',
      recordId: params.depositId,
      newValues: { type: params.type, amount: params.amount },
      reason: params.reason,
    });
  });
}
