import { Button } from '@/components/ui';

// Wraps a structured document (invoice/handover/return note) with print controls.
// Printing uses the browser engine which shapes Sinhala correctly (§10/§64). The CSS in
// index.css hides everything except .print-area during @media print, so this is a
// structured document — not a screenshot. "Download PDF" = the browser's Save as PDF.
export function DocumentModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-2 sm:p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-2 flex items-center justify-between no-print">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Close</Button>
            <Button onClick={() => window.print()}>Print / Save PDF</Button>
          </div>
        </div>
        <div className="print-area rounded-lg bg-white p-6 shadow-xl sm:p-10">{children}</div>
      </div>
    </div>
  );
}
