import { db } from '@/db/database';
import { uuid, now } from '@/lib/ids';
import { hashPassword, randomSalt } from '@/lib/hash';
import { audit } from './auditService';
import type { Role, User } from '@/domain/types';

export async function createUser(data: { username: string; full_name: string; role: Role; password: string }, actorId: string | null): Promise<void> {
  const exists = await db.users.where('username').equalsIgnoreCase(data.username.trim()).first();
  if (exists) throw new Error('Username already exists');
  const salt = randomSalt();
  const user: User = {
    id: uuid(),
    username: data.username.trim(),
    full_name: data.full_name,
    role: data.role,
    password_hash: await hashPassword(data.password, salt),
    password_salt: salt,
    active: true,
    created_at: now(),
    updated_at: now(),
  };
  await db.users.add(user);
  await audit({ userId: actorId, action: 'USER_CREATED', entity: 'users', recordId: user.id, newValues: { username: user.username, role: user.role } });
}

export async function resetPassword(userId: string, password: string, actorId: string | null): Promise<void> {
  const salt = randomSalt();
  await db.users.update(userId, { password_salt: salt, password_hash: await hashPassword(password, salt), updated_at: now() });
  await audit({ userId: actorId, action: 'USER_PASSWORD_RESET', entity: 'users', recordId: userId });
}

export async function setUserActive(userId: string, active: boolean, actorId: string | null): Promise<void> {
  await db.users.update(userId, { active, updated_at: now() });
  await audit({ userId: actorId, action: active ? 'USER_ENABLED' : 'USER_DISABLED', entity: 'users', recordId: userId });
}
