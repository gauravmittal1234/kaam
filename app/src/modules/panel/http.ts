import type { z } from 'zod';
import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { isAppError } from '@/lib/errors';
import { json, readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { LIMITS } from './contract';
import { PanelError, refuse } from './failure';
import { authenticatePanel, type PanelHolder } from './pairing';
import { countAsk } from './queries';

/**
 * What every panel route shares. JSON answers, no cookies, and no CORS headers on purpose: no
 * website should be able to call these. Nothing here logs a body, an address, a token or a name.
 */

const MAX_JSON_BYTES = 16 * 1024;
/** A job with the whole of its text, in any script. */
export const JOB_BYTES = 160 * 1024;

function refusalFor(error: unknown): PanelError | null {
  if (error instanceof PanelError) return error;
  if (!isAppError(error)) return null;
  // The account changed under the token.
  if (error.code === 'forbidden') return refuse.unauthorised();
  if (error.code === 'validation') return refuse.invalid(error.message);
  if (error.code === 'not_found') return refuse.notFound(error.message);
  return error.code === 'conflict' ? new PanelError('conflict', error.message) : null;
}

async function answer(event: string, work: () => Promise<unknown>): Promise<Response> {
  try {
    const done = await work();
    return done instanceof Response ? done : json(done);
  } catch (error) {
    let refusal = refusalFor(error);
    if (!refusal) {
      getLogger().error(event, { err: error });
      refusal = new PanelError('server_error', 'Something went wrong. Try again.');
    }
    return json({ error: { code: refusal.code, message: refusal.message } }, refusal.status);
  }
}

async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = MAX_JSON_BYTES,
): Promise<T> {
  const bytes = await readBodyWithin(request, {
    maxBytes,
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

/** A route for a connected browser. The token and the hourly limit come before the body. */
export const panelRoute = <T>(
  event: string,
  request: Request,
  schema: z.ZodType<T>,
  work: (holder: PanelHolder, body: T) => Promise<unknown>,
  { maxBytes }: { maxBytes?: number } = {},
) =>
  answer(event, async () => {
    const holder = await authenticatePanel(request.headers.get('authorization'));
    if ((await countAsk(holder.userId, new Date())) > LIMITS.asksPerHour) throw refuse.tooMany();
    return work(holder, await readJson(request, schema, maxBytes));
  });

/** The same for a route that only reads: no body, the same token and the same hourly limit. */
export const panelRead = (
  event: string,
  request: Request,
  work: (holder: PanelHolder) => Promise<unknown>,
) =>
  answer(event, async () => {
    const holder = await authenticatePanel(request.headers.get('authorization'));
    if ((await countAsk(holder.userId, new Date())) > LIMITS.asksPerHour) throw refuse.tooMany();
    return work(holder);
  });
