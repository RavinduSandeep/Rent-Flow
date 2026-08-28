import { useEffect, useState } from 'react';
import { db } from '@/db/database';
import { useSettings } from './useSettings';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Card, CardBody, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import { now } from '@/lib/ids';
import type { BusinessSettings } from '@/domain/types';

export function SettingsPage() {
  const { data } = useSettings();
  const qc = useQueryClient();
  const [form, setForm] = useState<BusinessSettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (data) setForm(data); }, [data]);
  if (!form) return <p className="text-sm text-slate-400">Loading…</p>;
  const set = (patch: Partial<BusinessSettings>) => setForm({ ...form, ...patch });

  async function save() {
    if (!form) return;
    await db.settings.put({ ...form, updated_at: now() });
    qc.invalidateQueries({ queryKey: ['settings'] });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Company, documents & reminder defaults" actions={<Button onClick={save}>{saved ? 'Saved ✓' : 'Save Settings'}</Button>} />

      <div className="space-y-4">
        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Company</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Company Name"><Input value={form.company_name} onChange={(e) => set({ company_name: e.target.value })} /></Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Email"><Input value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
            <Field label="Registration No"><Input value={form.registration_no} onChange={(e) => set({ registration_no: e.target.value })} /></Field>
            <Field label="Tax No"><Input value={form.tax_no} onChange={(e) => set({ tax_no: e.target.value })} /></Field>
            <Field label="Currency Symbol"><Input value={form.currency} onChange={(e) => set({ currency: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Address"><Textarea rows={2} value={form.address} onChange={(e) => set({ address: e.target.value })} /></Field></div>
          </div>
        </CardBody></Card>

        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Documents & Bilingual</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Item names on documents" hint="How English/Sinhala item names print (§10)">
              <Select value={form.document_item_language} onChange={(e) => set({ document_item_language: e.target.value as BusinessSettings['document_item_language'] })}>
                <option value="EN">English only</option>
                <option value="SI">Sinhala only</option>
                <option value="EN_SI">English + Sinhala (recommended)</option>
              </Select>
            </Field>
            <Field label="Tax (%)"><Input type="number" value={form.tax_percent} onChange={(e) => set({ tax_percent: parseFloat(e.target.value) || 0 })} /></Field>
            <div className="sm:col-span-2"><Field label="Terms & Conditions"><Textarea rows={3} value={form.terms} onChange={(e) => set({ terms: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="Document Footer"><Input value={form.document_footer} onChange={(e) => set({ document_footer: e.target.value })} /></Field></div>
          </div>
        </CardBody></Card>

        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Reminder Defaults (§55)</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Default reminder offset">
              <Select value={form.reminder_default_offset} onChange={(e) => set({ reminder_default_offset: e.target.value as BusinessSettings['reminder_default_offset'] })}>
                <option value="SAME_DAY">Same day as expected return</option>
                <option value="ONE_DAY_BEFORE">1 day before return</option>
                <option value="ONE_DAY_AFTER">1 day after return</option>
              </Select>
            </Field>
            <Field label="Default reminder time"><Input type="time" value={form.reminder_default_time} onChange={(e) => set({ reminder_default_time: e.target.value })} /></Field>
            <Field label="Default rental days"><Input type="number" value={form.default_rental_days} onChange={(e) => set({ default_rental_days: parseInt(e.target.value) || 1 })} /></Field>
            <Field label="Grace period (days)"><Input type="number" value={form.grace_period_days} onChange={(e) => set({ grace_period_days: parseInt(e.target.value) || 0 })} /></Field>
            <Field label="Late fee / day (Rs.)"><Input type="number" value={form.late_fee_per_day} onChange={(e) => set({ late_fee_per_day: parseFloat(e.target.value) || 0 })} /></Field>
          </div>
        </CardBody></Card>

        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Billing & Documents</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Rental day calculation" hint="How a day is charged (§17)">
              <Select value={form.rental_day_mode} onChange={(e) => set({ rental_day_mode: e.target.value as BusinessSettings['rental_day_mode'] })}>
                <option value="CALENDAR_DAY">Calendar day (midnight boundary)</option>
                <option value="TWENTYFOUR_HOUR">24-hour period</option>
                <option value="HOURLY">Hourly</option>
              </Select>
            </Field>
            <div />
            <Field label="Issue document title"><Input value={form.issue_document_title} onChange={(e) => set({ issue_document_title: e.target.value })} /></Field>
            <Field label="Final invoice title"><Input value={form.final_invoice_title} onChange={(e) => set({ final_invoice_title: e.target.value })} /></Field>
            <div className="sm:col-span-2">
              <Field label="Issue document terms & conditions (Sinhala)" hint="Printed on the Rental Issue Document">
                <Textarea className="si" rows={8} value={form.issue_terms} onChange={(e) => set({ issue_terms: e.target.value })} />
              </Field>
            </div>
          </div>
        </CardBody></Card>

        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Reservation Advance Policy (§8)</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Require advance to confirm">
              <Select value={form.reservation_require_advance ? 'yes' : 'no'} onChange={(e) => set({ reservation_require_advance: e.target.value === 'yes' })}>
                <option value="yes">Enabled</option>
                <option value="no">Disabled</option>
              </Select>
            </Field>
            <Field label="Advance type">
              <Select value={form.reservation_advance_type} onChange={(e) => set({ reservation_advance_type: e.target.value as BusinessSettings['reservation_advance_type'] })}>
                <option value="PERCENT">Percentage</option>
                <option value="FIXED">Fixed amount</option>
              </Select>
            </Field>
            <Field label={form.reservation_advance_type === 'PERCENT' ? 'Advance %' : 'Advance amount (Rs.)'}>
              <Input type="number" value={form.reservation_advance_value} onChange={(e) => set({ reservation_advance_value: parseFloat(e.target.value) || 0 })} />
            </Field>
          </div>
        </CardBody></Card>

        <Card><CardBody>
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Document Number Prefixes (§58)</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Customer"><Input value={form.prefix_customer} onChange={(e) => set({ prefix_customer: e.target.value })} /></Field>
            <Field label="Rental"><Input value={form.prefix_rental} onChange={(e) => set({ prefix_rental: e.target.value })} /></Field>
            <Field label="Payment"><Input value={form.prefix_payment} onChange={(e) => set({ prefix_payment: e.target.value })} /></Field>
            <Field label="Return"><Input value={form.prefix_return} onChange={(e) => set({ prefix_return: e.target.value })} /></Field>
            <Field label="Reminder"><Input value={form.prefix_reminder} onChange={(e) => set({ prefix_reminder: e.target.value })} /></Field>
            <Field label="Maintenance"><Input value={form.prefix_maintenance} onChange={(e) => set({ prefix_maintenance: e.target.value })} /></Field>
            <Field label="Asset"><Input value={form.prefix_asset} onChange={(e) => set({ prefix_asset: e.target.value })} /></Field>
          </div>
          <p className="mt-2 text-xs text-slate-400">Changing a prefix affects newly generated numbers only.</p>
        </CardBody></Card>
      </div>
    </div>
  );
}
