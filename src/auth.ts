import { createHash, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { query } from './db.js';

export interface CentralUser {
  id: string;
  email: string;
  username: string;
  isAdmin: boolean;
}

export type Principal =
  | { kind: 'service'; id: 'service' }
  | { kind: 'api_key'; id: string; centralUserId: string; username: string | null }
  | { kind: 'central_user'; id: string; user: CentralUser };

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function sameSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface CachedValidation {
  expiresAt: number;
  user: CentralUser | null;
}

const validationCache = new Map<string, CachedValidation>();

function cacheValidation(tokenHash: string, user: CentralUser | null, ttlMs: number) {
  if (validationCache.size > 1000) validationCache.clear();
  validationCache.set(tokenHash, { expiresAt: Date.now() + ttlMs, user });
}

export async function validateCentralToken(token: string): Promise<CentralUser | null> {
  const tokenHash = sha256(token);
  const cached = validationCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  try {
    const response = await fetch(`${config.centralApiUrl}/security/validate`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) {
      cacheValidation(tokenHash, null, 30_000);
      return null;
    }
    const payload = await response.json() as {
      valid?: boolean;
      user?: { id?: string; email?: string; username?: string; isAdmin?: boolean };
    };
    if (!payload.valid || !payload.user?.id) {
      cacheValidation(tokenHash, null, 30_000);
      return null;
    }
    const user: CentralUser = {
      id: String(payload.user.id),
      email: String(payload.user.email ?? ''),
      username: String(payload.user.username ?? ''),
      isAdmin: payload.user.isAdmin === true
    };
    cacheValidation(tokenHash, user, 60_000);
    return user;
  } catch {
    return null;
  }
}

function centralUserAllowed(user: CentralUser) {
  if (config.allowedCentralUserIds.includes(user.id)) return true;
  return !config.centralRequireAdmin || user.isAdmin;
}

export async function authenticateBearerToken(token: string): Promise<Principal | null> {
  if (config.apiKey && sameSecret(token, config.apiKey)) return { kind: 'service', id: 'service' };

  const keyHash = sha256(token);
  const keyResult = await query<{
    id: string;
    central_user_id: string;
    central_username: string | null;
  }>(
    `UPDATE api_keys
     SET last_used_at = now()
     WHERE key_hash = $1 AND revoked_at IS NULL
     RETURNING id, central_user_id, central_username`,
    [keyHash]
  );
  const apiKey = keyResult.rows[0];
  if (apiKey) {
    return {
      kind: 'api_key',
      id: apiKey.id,
      centralUserId: apiKey.central_user_id,
      username: apiKey.central_username
    };
  }

  if (!token.startsWith('eyJ')) return null;
  const user = await validateCentralToken(token);
  if (!user || !centralUserAllowed(user)) return null;
  return { kind: 'central_user', id: user.id, user };
}

export function principalActor(principal: Principal | undefined) {
  if (!principal) return { actorType: 'unknown', actorId: null };
  if (principal.kind === 'service') return { actorType: 'service', actorId: 'service' };
  if (principal.kind === 'api_key') return { actorType: 'api_key', actorId: principal.id };
  return { actorType: 'central_user', actorId: principal.id };
}
