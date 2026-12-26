import {
  clearGmailConnectToken,
  getCurrentUser,
  homePathFor,
  readGmailConnectToken,
  readSessionToken,
  SIGN_IN_PATH,
} from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getLogger } from '@/lib/logger';
import { finishConnect, safeReturnPath, type ConnectResult } from '@/modules/mailbox';

export const dynamic = 'force-dynamic';

/**
 * Google sends the browser back here. The answer in the address is believed only as
 * `finishConnect` describes. The next page is always one of ours: its address is built from
 * APP_URL and a short list of paths, never from anything in this request.
 */
export async function GET(request: Request): Promise<Response> {
  const [user, sessionToken, browserToken] = await Promise.all([
    getCurrentUser(),
    readSessionToken(),
    readGmailConnectToken(),
  ]);
  // Whatever happens next, this browser's half of the attempt is spent.
  await clearGmailConnectToken();
  if (!user || !sessionToken) return goTo(SIGN_IN_PATH);
  if (user.kind !== 'candidate') return goTo(homePathFor(user.kind));

  let result: ConnectResult;
  try {
    result = await finishConnect({
      userId: user.id,
      sessionToken,
      browserToken,
      query: singleValues(new URL(request.url).searchParams),
    });
  } catch (error) {
    getLogger().error('mailbox.callback_failed', { err: error });
    result = { outcome: 'error', returnTo: null };
  }

  const back = safeReturnPath(result.returnTo);
  if (result.outcome === 'connected' && back && back !== '/preferences') {
    return goTo(back.startsWith('/pitches/') ? `${back}#send` : back);
  }
  const query = new URLSearchParams({ gmail: result.outcome });
  if (back && back !== '/preferences') query.set('back', back);
  return goTo(`/preferences?${query}`);
}

/** Only what Google sends once. A name given twice is dropped, so no copy of it is chosen. */
function singleValues(params: URLSearchParams): Record<string, string> {
  const values: Record<string, string> = {};
  for (const name of ['state', 'code', 'error']) {
    const all = params.getAll(name);
    if (all.length === 1) values[name] = all[0]!;
  }
  return values;
}

const goTo = (path: string) =>
  new Response(null, {
    status: 303,
    headers: {
      Location: new URL(path, getConfig().appUrl).toString(),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
