import { create } from 'zustand';
import { db } from '@/db/database';
import { verifyPassword } from '@/lib/hash';
import { audit } from '@/services/auditService';
import type { Role, User } from '@/domain/types';
import type { Capability } from '@/domain/permissions';
import { can as roleCan } from '@/domain/permissions';

const SESSION_KEY = 'rentflow.session.userId';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  init: () => Promise<void>;
  login: (username: string, password: string) => Promise<boolean>;
  logout: () => void;
  can: (cap: Capability) => boolean;
  role: () => Role | undefined;
}

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  loading: true,
  error: null,

  // Restore a persisted session (only the user id is stored; the row is re-read).
  init: async () => {
    const id = localStorage.getItem(SESSION_KEY);
    if (!id) {
      set({ loading: false });
      return;
    }
    const user = await db.users.get(id);
    set({ user: user && user.active ? user : null, loading: false });
  },

  login: async (username, password) => {
    set({ error: null });
    const user = await db.users.where('username').equalsIgnoreCase(username.trim()).first();
    if (!user || !user.active) {
      set({ error: 'Invalid username or password' });
      return false;
    }
    const ok = await verifyPassword(password, user.password_salt, user.password_hash);
    if (!ok) {
      set({ error: 'Invalid username or password' });
      return false;
    }
    localStorage.setItem(SESSION_KEY, user.id);
    set({ user });
    await audit({ userId: user.id, action: 'LOGIN', entity: 'users', recordId: user.id });
    return true;
  },

  logout: () => {
    localStorage.removeItem(SESSION_KEY);
    set({ user: null });
  },

  can: (cap) => roleCan(get().user?.role, cap),
  role: () => get().user?.role,
}));
