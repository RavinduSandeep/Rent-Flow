import { useEffect, useState } from 'react';

// Surfaces connectivity for the ONLINE/OFFLINE indicator (§48). In local-first mode the
// app remains fully usable offline; this reflects browser connectivity for the user.
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
