import { useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Modal } from './ui';

// Camera QR/barcode scanner (§39). Decodes with html5-qrcode and returns the payload.
export function QrScanner({
  open,
  onClose,
  onScan,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (text: string) => void;
}) {
  const containerId = useRef(`qr-${Math.floor(performance.now())}`);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    const el = document.getElementById(containerId.current);
    if (!el) return;
    const scanner = new Html5Qrcode(containerId.current, { verbose: false });
    scannerRef.current = scanner;
    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decoded) => {
          if (stopped) return;
          stopped = true;
          onScan(decoded);
          scanner.stop().catch(() => undefined);
          onClose();
        },
        () => undefined,
      )
      .catch(() => undefined);
    return () => {
      stopped = true;
      scanner.stop().catch(() => undefined);
      scannerRef.current = null;
    };
  }, [open, onClose, onScan]);

  return (
    <Modal open={open} onClose={onClose} title="Scan QR / Barcode">
      <div id={containerId.current} className="mx-auto w-full max-w-sm overflow-hidden rounded-lg" />
      <p className="mt-2 text-center text-xs text-slate-400">Point the camera at an equipment QR code.</p>
    </Modal>
  );
}
