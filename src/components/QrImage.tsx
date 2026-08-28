import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// Renders a QR code image for a payload (used on the handover note and item labels).
export function QrImage({ value, size = 96 }: { value: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    QRCode.toDataURL(value, { width: size, margin: 1 }).then(setUrl).catch(() => setUrl(''));
  }, [value, size]);
  if (!url) return <div style={{ width: size, height: size }} className="bg-slate-100" />;
  return <img src={url} width={size} height={size} alt="QR" />;
}
