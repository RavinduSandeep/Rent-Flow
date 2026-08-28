import { useEffect, useState } from 'react';
import { db } from '@/db/database';
import { Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { CameraCapture } from '@/components/CameraCapture';
import { useAuth } from '@/features/auth/authStore';
import { createCustomer, updateCustomer, attachDocument, type CustomerFormData } from '@/services/customerService';
import { saveAttachment, attachmentObjectURL } from '@/services/attachmentService';
import type { Customer, DocumentKind } from '@/domain/types';

const empty: CustomerFormData = {
  customer_type: 'INDIVIDUAL', full_name: '', company_name: '', primary_phone: '', secondary_phone: '',
  whatsapp: '', email: '', address: '', billing_address: '', site_address: '', id_type: 'NIC',
  id_number: '', id_expiry: '', emergency_contact: '', notes: '', credit_limit: 0,
};

export function CustomerForm({
  customer, onClose, onSaved,
}: {
  customer: Customer | null;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState<CustomerFormData>(customer ? { ...empty, ...customer } : empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [camera, setCamera] = useState<DocumentKind | null>(null);
  const [docs, setDocs] = useState<{ kind: DocumentKind; url: string }[]>([]);
  // Newly captured but unsaved docs (for a brand-new customer) are held until save.
  const [pending, setPending] = useState<{ kind: DocumentKind; blob: Blob }[]>([]);

  const set = (patch: Partial<CustomerFormData>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (!customer) return;
    (async () => {
      const rows = await db.customer_documents.where('customer_id').equals(customer.id).toArray();
      const urls = await Promise.all(
        rows.map(async (r) => ({ kind: r.kind, url: (await attachmentObjectURL(r.attachment_id)) ?? '' })),
      );
      setDocs(urls.filter((u) => u.url));
    })();
  }, [customer]);

  async function onCapture(kind: DocumentKind, blob: Blob) {
    if (customer) {
      const attId = await saveAttachment(blob, `${kind}-${customer.customer_no}`);
      await attachDocument(customer.id, kind, attId, user?.id ?? null);
      setDocs((d) => [...d.filter((x) => x.kind !== kind), { kind, url: URL.createObjectURL(blob) }]);
    } else {
      setPending((p) => [...p.filter((x) => x.kind !== kind), { kind, blob }]);
      setDocs((d) => [...d.filter((x) => x.kind !== kind), { kind, url: URL.createObjectURL(blob) }]);
    }
  }

  async function save() {
    if (form.customer_type === 'INDIVIDUAL' && !form.full_name.trim()) { setErr('Full name is required'); return; }
    if (form.customer_type === 'COMPANY' && !form.company_name.trim()) { setErr('Company name is required'); return; }
    if (!form.primary_phone.trim()) { setErr('Primary phone is required'); return; }
    setBusy(true); setErr(null);
    try {
      let id: string;
      if (customer) {
        await updateCustomer(customer.id, form, user?.id ?? null);
        id = customer.id;
      } else {
        const c = await createCustomer(form, user?.id ?? null);
        id = c.id;
        // persist any pending ID captures now that we have a customer id
        for (const p of pending) {
          const attId = await saveAttachment(p.blob, `${p.kind}-${c.customer_no}`);
          await attachDocument(id, p.kind, attId, user?.id ?? null);
        }
      }
      onSaved(id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const docUrl = (k: DocumentKind) => docs.find((d) => d.kind === k)?.url;

  return (
    <Modal open onClose={onClose} title={customer ? `Edit ${customer.company_name || customer.full_name}` : 'New Customer'} wide>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Customer Type">
          <Select value={form.customer_type} onChange={(e) => set({ customer_type: e.target.value as 'INDIVIDUAL' | 'COMPANY' })}>
            <option value="INDIVIDUAL">Individual</option>
            <option value="COMPANY">Company</option>
          </Select>
        </Field>
        <Field label="Full Name" required={form.customer_type === 'INDIVIDUAL'}>
          <Input value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} />
        </Field>
        <Field label="Company Name" required={form.customer_type === 'COMPANY'}>
          <Input value={form.company_name} onChange={(e) => set({ company_name: e.target.value })} />
        </Field>
        <Field label="Primary Phone" required><Input value={form.primary_phone} onChange={(e) => set({ primary_phone: e.target.value })} /></Field>
        <Field label="Secondary Phone"><Input value={form.secondary_phone} onChange={(e) => set({ secondary_phone: e.target.value })} /></Field>
        <Field label="WhatsApp"><Input value={form.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></Field>
        <Field label="Email"><Input value={form.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        <Field label="Address"><Input value={form.address} onChange={(e) => set({ address: e.target.value })} /></Field>
        <Field label="Construction Site Address"><Input value={form.site_address} onChange={(e) => set({ site_address: e.target.value })} /></Field>
        <Field label="ID Type">
          <Select value={form.id_type} onChange={(e) => set({ id_type: e.target.value as CustomerFormData['id_type'] })}>
            <option value="NIC">NIC</option>
            <option value="PASSPORT">Passport</option>
            <option value="DRIVING_LICENCE">Driving Licence</option>
            <option value="OTHER">Other</option>
          </Select>
        </Field>
        <Field label="ID Number"><Input value={form.id_number} onChange={(e) => set({ id_number: e.target.value })} /></Field>
        <Field label="Emergency Contact"><Input value={form.emergency_contact} onChange={(e) => set({ emergency_contact: e.target.value })} /></Field>
        <Field label="Credit Limit (Rs.)"><Input type="number" value={form.credit_limit} onChange={(e) => set({ credit_limit: parseFloat(e.target.value) || 0 })} /></Field>
        <div className="sm:col-span-2">
          <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      </div>

      {/* Camera ID capture (§10) */}
      <div className="mt-4 rounded-lg border border-slate-200 p-3">
        <p className="mb-2 text-xs font-medium text-slate-600">Identity Documents (stored privately)</p>
        <div className="flex flex-wrap gap-4">
          {(['ID_FRONT', 'ID_BACK'] as DocumentKind[]).map((k) => (
            <div key={k} className="text-center">
              <div className="mb-1 grid h-24 w-36 place-items-center overflow-hidden rounded border border-dashed border-slate-300 bg-slate-50">
                {docUrl(k) ? <img src={docUrl(k)} alt={k} className="h-full w-full object-cover" /> : <span className="text-[10px] text-slate-400">No image</span>}
              </div>
              <Button variant="secondary" onClick={() => setCamera(k)}>
                {k === 'ID_FRONT' ? 'Capture ID Front' : 'Capture ID Back'}
              </Button>
            </div>
          ))}
        </div>
      </div>

      {err && <p className="mt-3 rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Customer'}</Button>
      </div>

      <CameraCapture
        open={camera !== null}
        title={camera === 'ID_FRONT' ? 'Capture ID — Front' : 'Capture ID — Back'}
        onClose={() => setCamera(null)}
        onCapture={(blob) => camera && onCapture(camera, blob)}
      />
    </Modal>
  );
}
