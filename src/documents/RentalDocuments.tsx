import { itemNameForDoc } from '@/lib/i18n';
import { fmtDate, fmtDateTime } from '@/lib/dates';
import { formatMoney, maskId, round2 } from '@/lib/money';
import { QrImage } from '@/components/QrImage';
import type { RentalDetail } from '@/features/rentals/useRentalDetail';
import type { DocItemLanguage } from '@/domain/types';
import type { FinalInvoiceBreakdown } from '@/services/invoiceService';

function CompanyHeader({ d, docTitle, docNo }: { d: RentalDetail; docTitle: string; docNo: string }) {
  const s = d.settings!;
  return (
    <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
      <div>
        {s.logo_data_url ? <img src={s.logo_data_url} alt="logo" className="mb-1 h-12" /> : null}
        <h1 className="text-lg font-bold text-slate-900">{s.company_name}</h1>
        <p className="whitespace-pre-line text-xs text-slate-600">{s.address}</p>
        <p className="text-xs text-slate-600">{s.phone} · {s.email}</p>
        {s.registration_no && <p className="text-xs text-slate-500">Reg: {s.registration_no}</p>}
      </div>
      <div className="text-right">
        <h2 className="text-base font-semibold uppercase text-slate-800">{docTitle}</h2>
        <p className="font-mono text-sm text-slate-700">{docNo}</p>
      </div>
    </div>
  );
}

function ItemNameCell({ en, si, mode }: { en: string; si: string; mode: DocItemLanguage }) {
  const nm = itemNameForDoc({ name_en: en, name_si: si }, mode);
  return (
    <div>
      <div>{nm.primary}</div>
      {nm.secondary && <div className="si text-xs text-slate-500">{nm.secondary}</div>}
    </div>
  );
}

export function Invoice({ d }: { d: RentalDetail }) {
  const { rental, customer, items, payments, settings } = d;
  if (!rental || !settings) return null;
  const mode = settings.document_item_language;
  const currency = settings.currency;
  const paid = payments.reduce((s, p) => s + (p.kind === 'REFUND' ? -p.amount : p.amount), 0);

  return (
    <div className="text-sm text-slate-800">
      <CompanyHeader d={d} docTitle="Invoice" docNo={`INV / ${rental.rental_no}`} />
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs font-semibold uppercase text-slate-400">Bill To</p>
          <p className="font-medium">{customer?.company_name || customer?.full_name}</p>
          <p className="text-xs text-slate-600">{customer?.primary_phone}</p>
          <p className="whitespace-pre-line text-xs text-slate-600">{customer?.address}</p>
          {customer?.id_number && <p className="text-xs text-slate-500">{customer.id_type}: {maskId(customer.id_number)}</p>}
        </div>
        <div className="text-right text-xs text-slate-600">
          <p>Rental No: <span className="font-mono">{rental.rental_no}</span></p>
          <p>Rental Date: {fmtDate(rental.start_at)}</p>
          <p>Expected Return: {fmtDate(rental.expected_return_at)}</p>
          <p>Invoice Date: {fmtDate(rental.created_at)}</p>
        </div>
      </div>

      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-slate-300 text-left text-xs uppercase text-slate-500">
            <th className="py-2">Equipment</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Rate</th>
            <th className="py-2 text-right">Units</th>
            <th className="py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-b border-slate-100">
              <td className="py-2"><ItemNameCell en={it.name_en} si={it.name_si} mode={mode} /></td>
              <td className="py-2 text-right">{it.quantity}</td>
              <td className="py-2 text-right">{formatMoney(it.unit_rate, currency)}</td>
              <td className="py-2 text-right">{it.duration_units} {it.rate_type.toLowerCase()}</td>
              <td className="py-2 text-right">{formatMoney(it.line_total, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <div className="w-64 space-y-1 text-sm">
          <Row label="Subtotal" value={formatMoney(rental.subtotal, currency)} />
          {rental.discount > 0 && <Row label="Discount" value={`- ${formatMoney(rental.discount, currency)}`} />}
          {rental.additional_charges > 0 && <Row label="Additional" value={formatMoney(rental.additional_charges, currency)} />}
          {rental.tax > 0 && <Row label="Tax" value={formatMoney(rental.tax, currency)} />}
          <div className="border-t border-slate-300 pt-1"><Row label="Total" value={formatMoney(rental.total, currency)} bold /></div>
          <Row label="Paid" value={formatMoney(paid, currency)} />
          <Row label="Balance" value={formatMoney(rental.total - paid, currency)} bold />
          <div className="mt-1 rounded bg-slate-50 p-1"><Row label="Security Deposit (held)" value={formatMoney(rental.deposit_total, currency)} /></div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-8 text-xs text-slate-500">
        <div>
          <p className="font-semibold text-slate-600">Terms</p>
          <p className="whitespace-pre-line">{settings.terms}</p>
        </div>
        <div className="flex items-end justify-between gap-4 pt-8">
          <div className="flex-1 border-t border-slate-400 pt-1 text-center">Customer Signature</div>
          <div className="flex-1 border-t border-slate-400 pt-1 text-center">For {settings.company_name}</div>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-slate-400">{settings.document_footer}</p>
    </div>
  );
}

export function HandoverNote({ d }: { d: RentalDetail }) {
  const { rental, customer, items, settings } = d;
  if (!rental || !settings) return null;
  const mode = settings.document_item_language;
  const currency = settings.currency;
  const advance = d.payments.filter((p) => p.kind === 'ADVANCE').reduce((s, p) => s + p.amount, 0);

  return (
    <div className="text-sm text-slate-800">
      <CompanyHeader d={d} docTitle={settings.issue_document_title} docNo={rental.rental_no} />
      <p className="mt-1 text-[11px] font-medium uppercase text-amber-600">Provisional — final charges are calculated on return</p>
      <div className="mt-3 flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase text-slate-400">Issued To</p>
          <p className="font-medium">{customer?.company_name || customer?.full_name}</p>
          <p className="text-xs text-slate-600">{customer?.primary_phone}</p>
          <p className="text-xs text-slate-600">Site: {customer?.site_address || '—'}</p>
          {customer?.id_number && <p className="text-xs text-slate-500">{customer.id_type}: {maskId(customer.id_number)}</p>}
        </div>
        <div className="text-right">
          <QrImage value={`RENTAL:${rental.rental_no}`} size={90} />
          <p className="mt-1 text-[10px] text-slate-400">Scan to open rental</p>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 rounded bg-slate-50 p-2 text-xs text-slate-600">
        <div>Start: <b>{fmtDateTime(rental.start_at)}</b></div>
        <div>Expected Return: <b>{fmtDateTime(rental.expected_return_at)}</b></div>
        <div>Reminder: <b>{fmtDateTime(rental.reminder_at)}</b></div>
      </div>

      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-slate-300 text-left text-xs uppercase text-slate-500">
            <th className="py-2">Equipment</th>
            <th className="py-2">Asset</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2">Condition</th>
            <th className="py-2">Accessories</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="border-b border-slate-100">
              <td className="py-2"><ItemNameCell en={it.name_en} si={it.name_si} mode={mode} /></td>
              <td className="py-2 font-mono text-xs">{it.asset_id ? '—' : ''}</td>
              <td className="py-2 text-right">{it.quantity}</td>
              <td className="py-2">{it.condition_out}</td>
              <td className="py-2 text-xs text-slate-500">{it.accessories || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-end">
        <div className="w-64 space-y-1 text-sm">
          <Row label="Estimated Rental" value={formatMoney(rental.total, currency)} />
          <Row label="Advance Paid" value={formatMoney(advance, currency)} />
          <Row label="Balance at Issue" value={formatMoney(rental.total - advance, currency)} bold />
          <div className="mt-1 rounded bg-slate-50 p-1"><Row label="Security Deposit (held)" value={formatMoney(rental.deposit_total, currency)} /></div>
        </div>
      </div>

      {/* Detailed rental terms & conditions (Sinhala) */}
      {settings.issue_terms && (
        <div className="mt-4 rounded border border-slate-200 p-2">
          <p className="si whitespace-pre-line text-[10px] leading-snug text-slate-600">{settings.issue_terms}</p>
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-8 text-xs">
        <div className="border-t border-slate-400 pt-3 text-center">
          <span className="si">පාරිභෝගික අත්සන</span> / Customer Signature
        </div>
        <div className="border-t border-slate-400 pt-3 text-center">
          <span className="si">දිනය</span> / Date &amp; Issued by
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-slate-400">{settings.document_footer}</p>
    </div>
  );
}

// FINAL invoice using actual return dates & the computed breakdown (§15).
export function FinalInvoice({ d, breakdown }: { d: RentalDetail; breakdown: FinalInvoiceBreakdown }) {
  const { rental, customer, settings } = d;
  if (!rental || !settings) return null;
  const mode = settings.document_item_language;
  const currency = settings.currency;

  return (
    <div className="text-sm text-slate-800">
      <CompanyHeader d={d} docTitle={settings.final_invoice_title} docNo={`INV / ${rental.rental_no}`} />
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs font-semibold uppercase text-slate-400">Bill To</p>
          <p className="font-medium">{customer?.company_name || customer?.full_name}</p>
          <p className="text-xs text-slate-600">{customer?.primary_phone}</p>
          {customer?.id_number && <p className="text-xs text-slate-500">{customer.id_type}: {maskId(customer.id_number)}</p>}
        </div>
        <div className="text-right text-xs text-slate-600">
          <p>Rental: <span className="font-mono">{rental.rental_no}</span></p>
          <p>Start: {fmtDate(rental.start_at)}</p>
          <p>Expected Return: {fmtDate(rental.expected_return_at)}</p>
          <p>Finalized: {fmtDate(breakdown.finalize_at)}</p>
        </div>
      </div>

      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-slate-300 text-left text-xs uppercase text-slate-500">
            <th className="py-2">Equipment</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Rate</th>
            <th className="py-2 text-right">Days</th>
            <th className="py-2 text-right">Rental</th>
            <th className="py-2 text-right">Damage / Loss</th>
          </tr>
        </thead>
        <tbody>
          {breakdown.lines.map((l) => (
            <tr key={l.rental_item_id} className="border-b border-slate-100">
              <td className="py-2"><ItemNameCell en={l.name_en} si={l.name_si} mode={mode} /></td>
              <td className="py-2 text-right">{l.quantity}</td>
              <td className="py-2 text-right">{formatMoney(l.unit_rate, currency)}</td>
              <td className="py-2 text-right">{l.days_charged}</td>
              <td className="py-2 text-right">{formatMoney(l.rental_charge, currency)}</td>
              <td className="py-2 text-right">
                {l.lost_charge > 0 && (
                  <div className="font-bold text-red-600">LOST {l.lost_quantity} · {formatMoney(l.lost_charge, currency)}</div>
                )}
                {l.damage_charge > 0 && <div className="text-slate-700">{formatMoney(l.damage_charge, currency)}</div>}
                {l.lost_charge === 0 && l.damage_charge === 0 && '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Missing / lost equipment — highlighted (user request) */}
      {breakdown.lines.some((l) => l.lost_quantity > 0) && (
        <div className="mt-3 rounded border border-red-300 bg-red-50 p-2">
          <p className="mb-1 text-xs font-bold uppercase text-red-700">Missing / Lost Equipment</p>
          <table className="w-full text-xs">
            <tbody>
              {breakdown.lines.filter((l) => l.lost_quantity > 0).map((l) => (
                <tr key={l.rental_item_id} className="text-red-700">
                  <td className="py-0.5 font-semibold">{l.name_en}<span className="si"> {l.name_si}</span></td>
                  <td className="py-0.5 text-right font-bold">{l.lost_quantity} × {formatMoney(round2(l.lost_charge / Math.max(1, l.lost_quantity)), currency)}</td>
                  <td className="py-0.5 text-right font-bold">{formatMoney(l.lost_charge, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex justify-end">
        <div className="w-64 space-y-1 text-sm">
          <Row label="Rental Charges" value={formatMoney(breakdown.subtotal, currency)} />
          {breakdown.additional_charges > 0 && <Row label="Damage / Additional" value={formatMoney(breakdown.additional_charges, currency)} />}
          {breakdown.discount > 0 && <Row label="Discount" value={`- ${formatMoney(breakdown.discount, currency)}`} />}
          {breakdown.tax > 0 && <Row label="Tax" value={formatMoney(breakdown.tax, currency)} />}
          <div className="border-t border-slate-300 pt-1"><Row label="Total" value={formatMoney(breakdown.total, currency)} bold /></div>
          <Row label="Advance Paid" value={formatMoney(breakdown.advance_paid, currency)} />
          <Row label="Other Payments" value={formatMoney(breakdown.other_payments, currency)} />
          <Row label={breakdown.amount_due >= 0 ? 'Amount Due' : 'Credit / Refundable'} value={formatMoney(Math.abs(breakdown.amount_due), currency)} bold />
          <div className="mt-1 rounded bg-slate-50 p-1"><Row label="Security Deposit (held)" value={formatMoney(breakdown.deposit_held, currency)} /></div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-8 text-xs">
        <div className="border-t border-slate-400 pt-1 text-center">Customer Signature</div>
        <div className="border-t border-slate-400 pt-1 text-center">For {settings.company_name}</div>
      </div>
      <p className="mt-2 text-center text-xs text-slate-400">{settings.document_footer}</p>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold' : ''}`}>
      <span className="text-slate-500">{label}</span>
      <span>{value}</span>
    </div>
  );
}
