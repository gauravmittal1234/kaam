import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getConfig } from '@/lib/config';
import { staffCookie } from './cookies';
import { getSessionStaff, revokeStaffSession, type StaffMember } from './staff';

/** Request-scoped helpers for the staff desk, apart from the ones for ordinary accounts. */

async function readStaffToken(): Promise<string | undefined> {
  return (await cookies()).get(staffCookie(getConfig()).name)?.value;
}

/** Read from the database once per request, so taking access away works at once. */
export const getCurrentStaff = cache(
  async (): Promise<StaffMember | null> => getSessionStaff(await readStaffToken()),
);

/**
 * Every staff page, action and route starts here. Anyone else, signed in or not, gets the
 * ordinary "page not found": the desk does not say that it exists.
 */
export async function requireStaff(): Promise<StaffMember> {
  return (await getCurrentStaff()) ?? notFound();
}

export async function setStaffCookie(token: string): Promise<void> {
  const { name, options } = staffCookie(getConfig());
  (await cookies()).set(name, token, options);
}

/** End this browser's staff session, if it has one. */
export async function endStaffSession(): Promise<void> {
  const token = await readStaffToken();
  if (token === undefined) return;
  await revokeStaffSession(token);
  const { name, options } = staffCookie(getConfig());
  (await cookies()).set(name, '', { ...options, maxAge: 0 });
}
