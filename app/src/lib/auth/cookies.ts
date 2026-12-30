import type { Config } from '@/lib/config';
import { SESSION_TTL_MS } from './sessions';
import { STAFF_COOKIE } from './staff-cookie';
import { STAFF_SESSION_TTL_MS } from './staff';

export interface SessionCookie {
  name: string;
  options: {
    httpOnly: true;
    sameSite: 'lax';
    secure: boolean;
    path: '/';
    maxAge: number;
  };
}

/**
 * The session cookie's name and attributes. In production it is Secure and uses the
 * `__Host-` prefix, which browsers only accept over HTTPS, for this host, with path "/".
 */
export function sessionCookie(config: Config): SessionCookie {
  return {
    name: config.isProduction ? '__Host-rolish_session' : 'rolish_session',
    options: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    },
  };
}

const prefixed = (config: Config, name: string) => (config.isProduction ? `__Host-${name}` : name);

/**
 * Holds the token that ties a sign-in code to the browser that asked for it.
 * Lives a little longer than a code does.
 */
export function signInCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_signin'),
    options: { ...sessionCookie(config).options, maxAge: 15 * 60 },
  };
}

/**
 * Marks a browser that has signed in as some email before. It grants no access; it only
 * gives the browser its own allowance of code requests for that email.
 */
export function deviceCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_device'),
    options: { ...sessionCookie(config).options, maxAge: 365 * 24 * 60 * 60 },
  };
}

/**
 * Ties a trip to Google's consent screen to the browser that began it. Lives as long as an
 * attempt does. SameSite=Lax still sends it when Google sends the browser back.
 */
export function gmailConnectCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_gmail'),
    options: { ...sessionCookie(config).options, maxAge: 10 * 60 },
  };
}

/**
 * What a hiring team member is looking for among their applicants. It can be a person's name, so
 * it is kept here and never in an address, where a log or a shared link would hold it.
 */
export function applicantSearchCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_applicants'),
    options: { ...sessionCookie(config).options, maxAge: 30 * 60 },
  };
}

/**
 * The number of the job somebody opened before they had an account, until their first run is
 * done. It is looked up like any other when they get there, and grants nothing.
 */
export function sharedJobCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_job'),
    options: { ...sessionCookie(config).options, maxAge: 7 * 24 * 60 * 60 },
  };
}

/**
 * What brought somebody here, kept for a week until they sign in: the address of the pitch page
 * they came from, the code of a shared role, or the code of a friend's invite. None of them opens
 * anything: each is looked up again when it is used.
 */
const carried =
  (name: string) =>
  (config: Config): SessionCookie => ({
    name: prefixed(config, name),
    options: { ...sessionCookie(config).options, maxAge: 7 * 24 * 60 * 60 },
  });
export const cameByPitchCookie = carried('rolish_from_pitch');
export const cameByShareCookie = carried('rolish_from_share');
export const cameByFriendCookie = carried('rolish_from_friend');

/**
 * Whose upgrade bar was closed in this browser, by the number of their account: somebody else who
 * signs in here still sees theirs. It comes back after two weeks.
 */
export function upgradeClosedCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, 'rolish_upgrade_closed'),
    options: { ...sessionCookie(config).options, maxAge: 14 * 24 * 60 * 60 },
  };
}

/** The session of someone on Rolish's staff. Never the same cookie as an ordinary session. */
export function staffCookie(config: Config): SessionCookie {
  return {
    name: prefixed(config, STAFF_COOKIE),
    options: { ...sessionCookie(config).options, maxAge: Math.floor(STAFF_SESSION_TTL_MS / 1000) },
  };
}
