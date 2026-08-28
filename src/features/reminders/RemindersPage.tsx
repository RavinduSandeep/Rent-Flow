import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/authStore';
import { useReminders, type EnrichedReminder } from './useReminders';
import { Badge, Button, Card, CardBody, EmptyState, Field, Input, Modal, PageHeader } from '@/components/ui';
import { ItemName } from '@/components/ItemName';
import { ReminderBadge } from '@/components/StatusBadges';
import { FollowupModal } from './FollowupModal';
import { markContacted, snooze } from '@/services/reminderService';
import { combineDateTime, fmtDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

type FilterKey = 'ALL' | 'OVERDUE' | 'DUE_TODAY' | 'ACTIVE' | 'SNOOZED' | 'CONTACTED' | 'UPCOMING' | 'RESOLVED';

export function RemindersPage() {
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const data = useReminders();
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [followupFor, setFollowupFor] = useState<EnrichedReminder | null>(null);
  const [snoozeFor, setSnoozeFor] = useState<EnrichedReminder | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    (data ?? []).forEach((r) => (c[r.display] = (c[r.display] ?? 0) + 1));
    return c;
  }, [data]);

  const visible = (data ?? []).filter((r) => {
    if (filter === 'ALL') return r.display !== 'RESOLVED' && r.display !== 'CANCELLED';
    return r.display === filter;
  });

  const manage = can('reminders.manage');

  return (
    <div>
      <PageHeader title="Reminders" subtitle="Return follow-ups & overdue rentals" />

      <div className="mb-4 flex flex-wrap gap-2">
        {(['ALL', 'OVERDUE', 'DUE_TODAY', 'ACTIVE', 'CONTACTED', 'SNOOZED', 'UPCOMING', 'RESOLVED'] as FilterKey[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${filter === f ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 border border-slate-200'}`}
          >
            {f.replace(/_/g, ' ')}{f !== 'ALL' && counts[f] ? ` (${counts[f]})` : ''}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No reminders in this view" hint="Reminders auto-resolve when all equipment is returned." />
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <Card key={r.reminder.id}>
              <CardBody>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <ReminderBadge display={r.display} />
                      {r.daysOverdue > 0 && <Badge color="red">Overdue {r.daysOverdue} day(s)</Badge>}
                      <span className="font-mono text-xs text-slate-400">{r.rental.rental_no}</span>
                    </div>
                    <div className="mt-1 text-base font-semibold text-slate-800">
                      {r.customer?.company_name || r.customer?.full_name}
                    </div>
                    <div className="text-sm text-slate-500">
                      {r.customer?.primary_phone}
                      {r.customer?.secondary_phone ? ` · ${r.customer.secondary_phone}` : ''}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <div>Expected: {fmtDate(r.rental.expected_return_at)}</div>
                    <div>Reminder: {fmtDate(r.reminder.reminder_at)}</div>
                    <div className="mt-1 text-slate-700">Balance: {formatMoney(r.balance)}</div>
                    <div>Deposit: {formatMoney(r.depositHeld)}</div>
                  </div>
                </div>

                {/* Outstanding items — both names (§8/§60) */}
                <div className="mt-3 rounded-lg bg-slate-50 p-3">
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-400">Outstanding</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    {r.outstandingItems.map((it, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="font-semibold text-amber-600">{it.outstanding}×</span>
                        <ItemName en={it.name_en} si={it.name_si} />
                      </div>
                    ))}
                  </div>
                </div>

                {r.lastContact && <p className="mt-2 text-xs text-slate-500">Last contact: {r.lastContact}</p>}

                <div className="mt-3 flex flex-wrap gap-2">
                  {r.customer?.primary_phone && (
                    <a href={`tel:${r.customer.primary_phone}`}><Button variant="secondary">📞 Call</Button></a>
                  )}
                  <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(r.customer?.primary_phone ?? '')}>Copy phone</Button>
                  {manage && <Button variant="secondary" onClick={() => markContacted(r.reminder.id, user?.id ?? null)}>Mark contacted</Button>}
                  {manage && <Button variant="secondary" onClick={() => setFollowupFor(r)}>Add follow-up</Button>}
                  {manage && <Button variant="secondary" onClick={() => setSnoozeFor(r)}>Snooze</Button>}
                  {can('returns.process') && r.outstandingQty > 0 && (
                    <Button onClick={() => navigate(`/returns/${r.rental.id}`)}>Process return</Button>
                  )}
                  <Button variant="ghost" onClick={() => navigate(`/rentals/${r.rental.id}`)}>Open rental</Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {followupFor && followupFor.customer && (
        <FollowupModal
          rentalId={followupFor.rental.id}
          reminderId={followupFor.reminder.id}
          customerId={followupFor.customer.id}
          onClose={() => setFollowupFor(null)}
          onSaved={() => setFollowupFor(null)}
        />
      )}
      {snoozeFor && (
        <SnoozeModal r={snoozeFor} onClose={() => setSnoozeFor(null)} userId={user?.id ?? null} />
      )}
    </div>
  );
}


function SnoozeModal({ r, onClose, userId }: { r: EnrichedReminder; onClose: () => void; userId: string | null }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('09:00');
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose} title="Snooze / Reschedule Reminder">
      <div className="space-y-3">
        <p className="text-xs text-slate-500">Original reminder: {fmtDate(r.reminder.original_reminder_at)}. History is preserved.</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="New reminder date" required><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer will return 2 Sep" /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!date}
            onClick={async () => {
              await snooze(r.reminder.id, combineDateTime(date, time), reason, userId);
              onClose();
            }}
          >
            Snooze
          </Button>
        </div>
      </div>
    </Modal>
  );
}
