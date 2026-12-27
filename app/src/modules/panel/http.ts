import type { z } from 'zod';
import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { isAppError } from '@/lib/errors';
import { json, readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { PanelError, refuse } from './failure';
import { authenticatePanel, type PanelHolder } from './pairing';

/**
 * What every panel route shares. JSON answers, no cookies, and no CORS headers on purpose: no
 * website should be able to call these. Nothing here logs a body, an address, a token or a name.
 */

const MAX_JSON_BYTES = 16 * 1024;

function refusalFor(error: unknown): PanelError | null {
  if (error instanceof PanelError) return error;
  if (!isAppError(error)) return null;
  // The account changed under the token.
  if (error.code === 'forbidden') return refuse.unauthorised();
  return error.code === 'validation' ? refuse.invalid(error.message) : null;
}

async function answer(event: string, work: () => Promise<unknown>): Promise<Response> {
  try {
    return json(await work());
  } catch (error) {
    let refusal = refusalFor(error);
    if (!refusal) {
      getLogger().error(event, { err: error });
      refusal = new PanelError('server_error', 'Something went wrong. Try again.');
    }
    return json({ error: { code: refusal.code, message: refusal.message } }, refusal.status);
  }
}

async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const bytes = await readBodyWithin(request, {
    maxBytes: MAX_JSON_BYTES,
    tooBig: '',
    refuse: () => refuse.invalid(),
  });
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw refuse.invalid();
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw refuse.invalid();
  return parsed.data;
}

/** The one route that needs no token: pairing. `address` is for the limit on wrong codes. */
export const openRoute = <T>(
  event: string,
  request: Request,
  schema: z.ZodType<T>,
  work: (body: T, address: string | null) => Promise<unknown>,
) =>
  answer(event, async () =>
    work(
      await readJson(request, schema),
      clientAddressFrom(request.headers.get('x-forwarded-for'), getConfig().trustedProxyHops),
    ),
  );

/** A route for a connected browser. The token is checked before the body is read. */
export const panelRoute = <T>(
  event: string,
  request: Request,
  schema: z.ZodType<T>,
  work: (holder: PanelHolder, body: T) => Promise<unknown>,
) =>
  answer(event, async () => {
    const holder = await authenticatePanel(request.headers.get('authorization'));
    return work(holder, await readJson(request, schema));
  });
