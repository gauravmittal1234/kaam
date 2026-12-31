import type { AccountKind, User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';

/** Pure checks, shared by the request helpers in `./index`. */

export function assertUser(user: User | null): User {
  if (!user) throw errors.unauthenticated();
  return user;
}

export function assertRole(user: User | null, kind: AccountKind): User {
  const known = assertUser(user);
  if (known.kind !== kind) throw errors.forbidden();
  return known;
}

export const SIGN_IN_PATH = '/sign-in';

export function homePathFor(kind: AccountKind): '/home' | '/hiring' {
  return kind === 'hiring' ? '/hiring' : '/home';
}

/** Home for somebody who asked for the other side, where they are told why they are here. */
export const otherSidePath = (kind: AccountKind): string => `${homePathFor(kind)}?side=other`;
