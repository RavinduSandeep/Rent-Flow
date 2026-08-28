import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from './ui';

// Camera capture for phone/desktop browsers (§10/§37). Opens getUserMedia, lets the user
// capture → preview → retake → confirm, and returns a Blob. Falls back to a file input
// (which on mobile offers the camera) if getUserMedia is unavailable or denied.
export function CameraCapture({
  open,
  title,
  onClose,
  onCapture,
  facingMode = 'environment',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onCapture: (blob: Blob) => void;
  facingMode?: 'environment' | 'user';
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [preview, setPreview] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPreview(null);
    setError(null);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera-api');
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode }, audio: false });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setError('Camera unavailable — use the file picker below (it opens the camera on phones).');
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, facingMode]);

  function snap() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && setPreview(blob), 'image/jpeg', 0.85);
  }

  function confirm() {
    if (preview) {
      onCapture(preview);
      onClose();
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="space-y-3">
        {error && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">{error}</p>}
        {!preview ? (
          <>
            <div className="overflow-hidden rounded-lg bg-black">
              <video ref={videoRef} playsInline muted className="mx-auto max-h-72 w-full object-contain" />
            </div>
            {!error && (
              <Button className="w-full" onClick={snap}>
                Capture
              </Button>
            )}
            <div>
              <input
                type="file"
                accept="image/*"
                capture={facingMode === 'user' ? 'user' : 'environment'}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPreview(f);
                }}
                className="block w-full text-xs text-slate-500 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-2"
              />
            </div>
          </>
        ) : (
          <>
            <img src={URL.createObjectURL(preview)} alt="preview" className="mx-auto max-h-72 rounded-lg" />
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setPreview(null)}>
                Retake
              </Button>
              <Button variant="success" className="flex-1" onClick={confirm}>
                Confirm & Save
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
