import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { isAppError } from '@/lib/errors';
import { json, readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { NotetakerError, refuse } from './failure';
import { authenticateToken, type TokenHolder } from './pairing';

/**
 * What every notetaker route shares. Answers are JSON and never a redirect. There are no
 * CORS headers on purpose: the extension does not need them and no website should have them.
 * Nothing here logs a body, a token, a code or a name.
 */

const MAX_JSON_BYTES = 64 * 1024;

async function answer(event: string, work: () => Promise<unknown>): Promise<Response> {
  try {
    return json(await work());
  } catch (error) {
    if (error instanceof NotetakerError) {
      return json({ error: { code: error.code, message: error.message } }, error.status);
    }
    // The only plain refusal a token holder can meet: the account changed under it.
    if (isAppError(error) && error.code === 'forbidden') {
      const refused = refuse.unauthorised();
      return json({ error: { code: refused.code, message: refused.message } }, refused.status);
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
