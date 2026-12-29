/**
 * The address of one job, as it is shared around: `/matches/123`. Somebody who opens it signed
 * out signs in and goes on to it. Only the number of the job is ever passed along, and the
 * address is made from it here, so a link can lead to no other page and to no other site.
 */

/** Set by `src/proxy.ts` on every request, over anything the browser sent under that name. */
export const PATH_HEADER = 'x-rolish-path';

const MOST = 2_147_483_647;

/** A job's number out of an address or a form. Null for anything else. */
export function sharedJobId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= MOST ? id : null;
}

export const sharedJobPath = (id: number): string => `/matches/${id}`;

/** Where somebody signed out goes: sign-in, which knows the job when they opened one. */
export function signInPathFrom(path: string | null): string {
  const id = sharedJobId(/^\/matches\/(\d+)\/?$/.exec(path ?? '')?.[1]);
  return id === null ? '/sign-in' : `/sign-in?job=${id}`;
}
