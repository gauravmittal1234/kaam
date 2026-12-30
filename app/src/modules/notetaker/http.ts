import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { isAppError } from '@/lib/errors';
import { requireRole } from '@/lib/auth';
import { assertSameOrigin, json, readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { NotetakerError, refuse } from './failure';
import { authenticateToken, type TokenHolder } from './pairing';

/**
 * What every notetaker route shares. Answers are JSON and never a redirect. There are no
 * CORS headers on purpose: the extension does not need them and no website should have them.
 * Nothing here logs a body, a token, a code or a name.
 */

const MAX_JSON_BYTES = 64 * 1024;

/** Refusals of the module's own functions, in the contract's words. */
const PLAIN = {
  not_found: 'not_found',
  validation: 'invalid_request',
  rate_limited: 'rate_limited',
} as const;

async function answer(event: string, work: () => Promise<unknown>): Promise<Response> {
  try {
    return json(await work());
  } catch (error) {
    if (error instanceof NotetakerError) {
      return json({ error: { code: error.code, message: error.message } }, error.status);
    }
    // A Rolish page whose person signed out meanwhile.
    if (isAppError(error) && error.code === 'unauthenticated') {
      const refused = refuse.unauthorised();
      return json({ error: { code: refused.code, message: refused.message } }, refused.status);
    }
    // The only plain refusal a token holder can meet: the account changed under it.
    if (isAppError(error) && error.code === 'forbidden') {
      const refused = refuse.unauthorised();
      return json({ error: { code: refused.code, message: refused.message } }, refused.status);
    }
    if (isAppError(error) && error.code in PLAIN) {
      const code = PLAIN[error.code as keyof typeof PLAIN];
      return json({ error: { code, message: error.message } }, error.status);
    }
    getLogger().error(event, { err: error });
    return json(
      { error: { code: 'server_error', message: 'Something went wrong. Try again.' } },
      500,
    );
  }
}

/** A route anyone may call. Only pairing is one. */
export const openRoute = (event: string, work: () => Promise<unknown>) => answer(event, work);

/** A route for a paired browser. The token is checked before anything else is looked at. */
export const tokenRoute = (
  event: string,
  request: Request,
  work: (holder: TokenHolder) => Promise<unknown>,
) => answer(event, async () => work(await authenticateToken(request.headers.get('authorization'))));

/** A route for a Rolish page: the session cookie, and only from Rolish itself. */
export const pageRoute = (
  event: string,
  request: Request,
  work: (person: { userId: number }) => Promise<unknown>,
) =>
  answer(event, async () => {
    assertSameOrigin(request);
    const user = await requireRole('candidate');
    return work({ userId: user.id });
  });

export async function readBytes(
  request: Request,
  maxBytes: number,
  tooLarge: () => Error,
): Promise<Uint8Array> {
  return readBodyWithin(request, { maxBytes, tooBig: '', refuse: tooLarge });
}

export async function readJson(request: Request): Promise<unknown> {
  const bytes = await readBytes(request, MAX_JSON_BYTES, refuse.invalid);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw refuse.invalid();
  }
}

/** Where the request came from, for the limit on wrong codes. Null when it cannot be known. */
export const addressOf = (request: Request): string | null =>
  clientAddressFrom(request.headers.get('x-forwarded-for'), getConfig().trustedProxyHops);
