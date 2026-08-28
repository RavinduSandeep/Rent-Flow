import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '@/features/auth/authStore';

// Initializes the auth session once, then renders the routed app.
export function Root() {
  const init = useAuth((s) => s.init);
  const loading = useAuth((s) => s.loading);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    init().finally(() => setReady(true));
  }, [init]);

  if (!ready || loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-100">
        <div className="animate-pulse text-sm text-slate-400">Loading RentFlow…</div>
      </div>
    );
  }
  return <Outlet />;
}
