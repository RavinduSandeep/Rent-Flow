import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAuth } from '@/features/auth/authStore';
import { Badge, Button, Field, Input, Modal, PageHeader, Select } from '@/components/ui';
import { createUser, resetPassword, setUserActive } from '@/services/userService';
import { ROLES, type Role, type User } from '@/domain/types';

export function UsersPage() {
  const { user: me } = useAuth();
  const users = useLiveQuery(() => db.users.toArray(), []) as User[] | undefined;
  const [creating, setCreating] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);

  return (
    <div>
      <PageHeader title="Users" subtitle="Roles & access" actions={<Button onClick={() => setCreating(true)}>+ Add User</Button>} />
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Username</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users?.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-medium text-slate-800">{u.full_name}</td>
                <td className="px-4 py-3 font-mono text-xs">{u.username}</td>
                <td className="px-4 py-3"><Badge color="blue">{u.role.replace(/_/g, ' ')}</Badge></td>
                <td className="px-4 py-3"><Badge color={u.active ? 'green' : 'slate'}>{u.active ? 'Active' : 'Disabled'}</Badge></td>
                <td className="px-4 py-3 text-right">
                  <Button variant="ghost" onClick={() => setResetFor(u)}>Reset password</Button>
                  {u.id !== me?.id && (
                    <Button variant="ghost" onClick={() => setUserActive(u.id, !u.active, me?.id ?? null)}>{u.active ? 'Disable' : 'Enable'}</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-amber-600">
        Note: this is interim local authentication for Milestone 1. Real authentication (Supabase Auth + row-level security) arrives in the cloud phase.
      </p>

      {creating && <CreateUserModal onClose={() => setCreating(false)} actorId={me?.id ?? null} />}
      {resetFor && <ResetModal user={resetFor} onClose={() => setResetFor(null)} actorId={me?.id ?? null} />}
    </div>
  );
}

function CreateUserModal({ onClose, actorId }: { onClose: () => void; actorId: string | null }) {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('COUNTER_STAFF');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (!username.trim() || !password.trim()) { setErr('Username and password required'); return; }
    try { await createUser({ username, full_name: fullName, role, password }, actorId); onClose(); }
    catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal open onClose={onClose} title="Add User">
      <div className="space-y-3">
        <Field label="Full Name"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label="Username" required><Input value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
        <Field label="Role"><Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}</Select></Field>
        <Field label="Password" required><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {err && <p className="rounded bg-red-50 p-2 text-xs text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Create</Button></div>
      </div>
    </Modal>
  );
}

function ResetModal({ user, onClose, actorId }: { user: User; onClose: () => void; actorId: string | null }) {
  const [password, setPassword] = useState('');
  return (
    <Modal open onClose={onClose} title={`Reset password — ${user.username}`}>
      <div className="space-y-3">
        <Field label="New Password" required><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!password} onClick={async () => { await resetPassword(user.id, password, actorId); onClose(); }}>Reset</Button>
        </div>
      </div>
    </Modal>
  );
}
