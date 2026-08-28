import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './authStore';
import { Button, Card, CardBody, Field, Input } from '@/components/ui';

export function LoginPage() {
  const { login, user, error } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate('/', { replace: true });
  }, [user, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const ok = await login(username, password);
    setBusy(false);
    if (ok) navigate('/', { replace: true });
  }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-900 p-4">
      <Card className="w-full max-w-sm">
        <CardBody className="space-y-4">
          <div className="text-center">
            <span className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-xl bg-brand-600 text-2xl font-bold text-white">R</span>
            <h1 className="text-lg font-semibold text-slate-800">RentFlow</h1>
            <p className="text-xs text-slate-500">Construction Equipment Rental Management</p>
          </div>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Username" required>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
            </Field>
            <Field label="Password" required>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            {error && <p className="rounded bg-red-50 p-2 text-xs text-red-600">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <p className="rounded-lg bg-slate-50 p-2 text-center text-[11px] leading-relaxed text-slate-400">
            Demo logins — admin / admin123 · manager / manager123 · counter / counter123 · store / store123.
            <br />Change these after first login (Users page).
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
