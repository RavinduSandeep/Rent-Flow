import { create } from 'zustand';
import { useEffect } from 'react';
import { clsx } from 'clsx';

type ToastKind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: ToastKind; message: string; }

interface ToastState {
  toasts: Toast[];
  push: (kind: ToastKind, message: string) => void;
  remove: (id: number) => void;
}

let seq = 1;
const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, message) => {
    const id = seq++;
    set((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4000);
  },
  remove: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

// Imperative helpers usable from anywhere (services, event handlers).
export const toast = {
  success: (m: string) => useToastStore.getState().push('success', m),
  error: (m: string) => useToastStore.getState().push('error', m),
  info: (m: string) => useToastStore.getState().push('info', m),
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const remove = useToastStore((s) => s.remove);
  useEffect(() => undefined, []);
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 no-print" role="status" aria-live="polite">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => remove(t.id)}
          className={clsx(
            'max-w-sm rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-all',
            t.kind === 'success' && 'bg-emerald-600',
            t.kind === 'error' && 'bg-red-600',
            t.kind === 'info' && 'bg-slate-800',
          )}
        >
          {t.message}
        </button>
      ))}
    </div>
  );
}
