import { create } from 'zustand';
import { Button, Modal } from './ui';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}
interface ConfirmState {
  open: boolean;
  options: ConfirmOptions | null;
  resolve: ((ok: boolean) => void) | null;
  show: (o: ConfirmOptions) => Promise<boolean>;
  close: (ok: boolean) => void;
}

const useConfirmStore = create<ConfirmState>((set, get) => ({
  open: false,
  options: null,
  resolve: null,
  show: (options) =>
    new Promise<boolean>((resolve) => set({ open: true, options, resolve })),
  close: (ok) => {
    get().resolve?.(ok);
    set({ open: false, options: null, resolve: null });
  },
}));

// Imperative confirm: `if (await confirm({ title, message })) { ... }`
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return useConfirmStore.getState().show(options);
}

export function ConfirmHost() {
  const { open, options, close } = useConfirmStore();
  if (!open || !options) return null;
  return (
    <Modal open onClose={() => close(false)} title={options.title}>
      <p className="text-sm text-slate-600">{options.message}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
        <Button variant={options.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
          {options.confirmLabel ?? 'Confirm'}
        </Button>
      </div>
    </Modal>
  );
}
