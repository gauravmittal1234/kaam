import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getConfig } from '@/lib/config';
import type { AccountKind, User } from '@/lib/db/schema';
import { sessionCookie } from './cookies';
import { SIGN_IN_PATH, assertRole, assertUser, homePathFor } from './guards';
import { getSessionUser } from './sessions';

/**
 * Request-scoped auth helpers for server components, server actions and route handlers.
 *
 *   const user = await requireUser();          // throws AppError 401
 *   const user = await requireRole('hiring');  // throws AppError 401 / 403
 *   const user = await requirePageUser('candidate'); // pages: redirects instead of throwing
 *
 * Checking the session is not enough on its own: also check the caller's right to the
 * specific record being read or changed.
 */

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookie(getConfig()).name)?.value;
}

/** The signed-in user, or null. Looked up once per request. */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  return getSessionUser(await readSessionToken());
});

export async function requireUser(): Promise<User> {
  return assertUser(await getCurrentUser());
}

export async function requireRole(kind: AccountKind): Promise<User> {
  return assertRole(await getCurrentUser(), kind);
}

/**
 * For pages and layouts: nobody signed in goes to sign-in; someone of the other
 * kind goes to their own home.
 */
export async function requirePageUser(kind?: AccountKind): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(SIGN_IN_PATH);
  if (kind && user.kind !== kind) redirect(homePathFor(user.kind));
  return user;
}

export async function setSessionCookie(token: string): Promise<void> {
  const { name, options } = sessionCookie(getConfig());
  (await cookies()).set(name, token, options);
}

export async function clearSessionCookie(): Promise<void> {
  const { name, options } = sessionCookie(getConfig());
  (await cookies()).set(name, '', { ...options, maxAge: 0 });
}

/**
 * The caller's address, for rate limiting only. Behind a proxy this trusts the first
 * X-Forwarded-For entry; the host in front of the app must set that header itself.
 */
export async function clientIp(): Promise<string> {
  const list = await headers();
  return list.get('x-forwarded-for')?.split(',')[0]?.trim() || list.get('x-real-ip') || 'unknown';
}

export { SIGN_IN_PATH, homePathFor } from './guards';
export type { User, AccountKind };
