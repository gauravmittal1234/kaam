import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { getConfig } from '@/lib/config';
import type { AccountKind, User } from '@/lib/db/schema';
import { clientAddressFrom } from './client-address';
import {
  cameByFriendCookie,
  cameByPitchCookie,
  cameByShareCookie,
  deviceCookie,
  applicantSearchCookie,
  gmailConnectCookie,
  sessionCookie,
  sharedJobCookie,
  signInCookie,
  upgradeClosedCookie,
  type SessionCookie,
} from './cookies';
import { assertRole, assertUser, otherSidePath } from './guards';
import { getSessionUser } from './sessions';
import { PATH_HEADER, sharedJobId, signInPathFrom } from './shared-job';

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
 * For pages and layouts: nobody signed in goes to sign-in, which keeps the job when they opened
 * the link of one; someone of the other kind goes to their own home.
 */
export async function requirePageUser(kind?: AccountKind): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(signInPathFrom((await headers()).get(PATH_HEADER)));
  if (kind && user.kind !== kind) redirect(otherSidePath(user.kind));
  return user;
}

export async function setSessionCookie(token: string): Promise<void> {
  const { name, options } = sessionCookie(getConfig());
  (await cookies()).set(name, token, options);
}

export async function clearSessionCookie(): Promise<void> {
  const { name, options } = sessionCookie(getConfig());
  (await cookies()).set(name, '', { ...options, maxAge: 0 });
  // The next person on this device does not see who was looked for.
  await setApplicantSearch('');
}

type CookieKind = (config: ReturnType<typeof getConfig>) => SessionCookie;

async function readCookie(kind: CookieKind): Promise<string | undefined> {
  return (await cookies()).get(kind(getConfig()).name)?.value;
}
async function writeCookie(kind: CookieKind, value: string | null): Promise<void> {
  const { name, options } = kind(getConfig());
  (await cookies()).set(name, value ?? '', value === null ? { ...options, maxAge: 0 } : options);
}

/** The token tying a pending sign-in code to this browser. See `@/lib/auth/service`. */
export const readSignInToken = () => readCookie(signInCookie);
export const setSignInToken = (token: string) => writeCookie(signInCookie, token);
export const clearSignInToken = () => writeCookie(signInCookie, null);

/** The known-device token, if this browser has signed in before. */
export const readDeviceToken = () => readCookie(deviceCookie);
export const setDeviceToken = (token: string) => writeCookie(deviceCookie, token);

/** What the applicants are searched for. See `applicantSearchCookie`. */
export const readApplicantSearch = () => readCookie(applicantSearchCookie);
export const setApplicantSearch = (words: string) =>
  writeCookie(applicantSearchCookie, words || null);

/** The secret half of a trip to Google. See `@/modules/mailbox/connect`. */
export const readGmailConnectToken = () => readCookie(gmailConnectCookie);
export const setGmailConnectToken = (token: string) => writeCookie(gmailConnectCookie, token);
export const clearGmailConnectToken = () => writeCookie(gmailConnectCookie, null);

/** The job somebody came for before they had an account. See `./shared-job`. */
export const readSharedJob = async () => sharedJobId(await readCookie(sharedJobCookie));
export const setSharedJob = (id: number) => writeCookie(sharedJobCookie, String(id));
export const clearSharedJob = () => writeCookie(sharedJobCookie, null);

/** Did this person close the upgrade bar here in the last two weeks? */
export const isUpgradeClosed = async (userId: number) =>
  (await readCookie(upgradeClosedCookie)) === String(userId);
export const setUpgradeClosed = (userId: number) =>
  writeCookie(upgradeClosedCookie, String(userId));

/** What brought them here, until they sign in. See `cameByPitchCookie`. */
export const readCameBy = async () => ({
  pitch: await readCookie(cameByPitchCookie),
  share: await readCookie(cameByShareCookie),
  friend: await readCookie(cameByFriendCookie),
});
const CAME_BY = {
  pitch: cameByPitchCookie,
  share: cameByShareCookie,
  friend: cameByFriendCookie,
};
export const setCameBy = (what: keyof typeof CAME_BY, value: string | null) =>
  writeCookie(CAME_BY[what], value);
export async function clearCameBy(): Promise<void> {
  await setCameBy('pitch', null);
  await setCameBy('share', null);
  await setCameBy('friend', null);
}

/**
 * The caller's address (or address block), for rate limiting only, or null when it is
 * not known. Only X-Forwarded-For entries added by our own proxies are believed; how
 * many there are is the TRUSTED_PROXY_HOPS setting. See `./client-address`.
 */
export async function clientAddress(): Promise<string | null> {
  return clientAddressFrom((await headers()).get('x-forwarded-for'), getConfig().trustedProxyHops);
}

export { SIGN_IN_PATH, homePathFor, otherSidePath } from './guards';
export { sharedJobId, sharedJobPath } from './shared-job';
export type { User, AccountKind };
