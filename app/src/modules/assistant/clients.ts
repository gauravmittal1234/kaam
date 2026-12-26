import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { z } from 'zod';
import { checkUrl, resolvePublicAddress, type HostResolver } from '@/adapters/web-research/net';
import {
  httpsTransport,
  type Transport,
  type TransportResponse,
} from '@/adapters/web-research/transport';
import { hashIp } from '@/lib/auth/codes';
import { getConfig } from '@/lib/config';
import { first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { OAuthProblem, tooMany } from './problem';

/**
 * The apps that may ask to connect. An app is known in one of two ways: it registered
 * itself here (RFC 7591), or its id is the https address of a document that describes it
 * (Client ID Metadata Documents). Every app is a public client: it holds no secret, and
 * proves itself with PKCE.
 */

export interface Client {
  id: number;
  key: string;
  kind: 'registered' | 'document';
  name: string;
  redirectUris: string[];
}

const HOUR_MS = 60 * 60 * 1000;
const REGISTRATIONS_PER_ADDRESS_PER_HOUR = 20;
/** Shared by everyone whose address is not known (TRUSTED_PROXY_HOPS=0). Counted apart. */
const REGISTRATIONS_FROM_UNKNOWN_PER_HOUR = 60;
/** For everyone with a known address together. */
const REGISTRATIONS_PER_HOUR = 2000;
/** A registration that nobody ever connected is deleted after this long. */
const UNUSED_KEPT_MS = 7 * 24 * HOUR_MS;
const DOCUMENT_READS_PER_PERSON_PER_HOUR = 30;
const DOCUMENT_MAX_BYTES = 10 * 1024;
const DOCUMENT_TIMEOUT_MS = 5000;
const DOCUMENT_FRESH_MIN_S = 5 * 60;
const DOCUMENT_FRESH_MAX_S = 24 * 60 * 60;

/** One short line. Control, invisible and text-direction characters are dropped. */
export function cleanName(name: string | undefined): string {
  const clean = (name ?? '')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return clean || 'Unnamed app';
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseRedirect(uri: string): URL | null {
  if (uri.length > 2000 || uri.includes('#')) return null;
  try {
    const url = new URL(uri);
    return url.username === '' && url.password === '' ? url : null;
  } catch {
    return null;
  }
}

const isLoopback = (url: URL) => url.protocol === 'http:' && LOOPBACK.has(url.hostname);

/** An app on this computer (http, loopback) or a website (https). Nothing else. */
export function isAllowedRedirect(uri: string): boolean {
  const url = parseRedirect(uri);
  return url !== null && (url.protocol === 'https:' || isLoopback(url));
}

/** The site a redirect address is on, or null for an app on the person's own computer. */
export function redirectHost(uri: string): string | null {
  const url = parseRedirect(uri);
  return url && !isLoopback(url) ? url.host : null;
}

/**
 * The address asked for must be one that was registered, character for character. The one
 * exception is RFC 8252: an app on the person's computer gets a new port every time, so
 * for a loopback address everything but the port must match.
 */
export function matchesRedirect(registered: string[], asked: string): boolean {
  if (!isAllowedRedirect(asked)) return false;
  if (registered.includes(asked)) return true;
  const withoutPort = (uri: string) => {
    const url = parseRedirect(uri);
    return url && isLoopback(url) ? `${url.hostname}${url.pathname}${url.search}` : null;
  };
  const wanted = withoutPort(asked);
  return wanted !== null && registered.some((uri) => withoutPort(uri) === wanted);
}

interface ClientRow {
  id: number;
  client_key: string;
  kind: Client['kind'];
  name: string;
  redirect_uris: string[];
  fresh_until: Date | null;
}

const toClient = (row: ClientRow): Client => ({
  id: row.id,
  key: row.client_key,
  kind: row.kind,
  name: row.name,
  redirectUris: row.redirect_uris,
});

const COLUMNS = 'id, client_key, kind, name, redirect_uris, fresh_until';

async function loadClient(key: string, tx: Sql = sqlPool()): Promise<ClientRow | null> {
  return first(
    await tx.query<ClientRow>(`SELECT ${COLUMNS} FROM oauth_clients WHERE client_key = $1`, [key]),
  );
}

// --- apps that register themselves --------------------------------------------------

const registrationSchema = z.object({
  client_name: z.string().max(500).optional(),
  redirect_uris: z.array(z.string()).optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
});

export async function registerClient(
  input: unknown,
  { ip, now = new Date() }: { ip: string | null; now?: Date },
): Promise<Client> {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) {
    throw new OAuthProblem('invalid_client_metadata', 'The registration could not be read.');
  }
  const { client_name, redirect_uris: uris = [], grant_types, response_types } = parsed.data;
  if (uris.length < 1 || uris.length > 10 || !uris.every(isAllowedRedirect)) {
    throw new OAuthProblem(
      'invalid_redirect_uri',
      'Give 1 to 10 redirect addresses, each https or http on localhost.',
    );
  }
  if (grant_types && !grant_types.includes('authorization_code')) {
    throw new OAuthProblem('invalid_client_metadata', 'Only authorization_code is supported.');
  }
  if (response_types && !response_types.includes('code')) {
    throw new OAuthProblem(
      'invalid_client_metadata',
      'Only the response type "code" is supported.',
    );
  }
  const ipHash = ip ? hashIp(getConfig().authSecret, ip) : null;
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, 'oauth-register');
    await tx.query(
      `DELETE FROM oauth_clients a WHERE kind = 'registered' AND created_at <= $1
         AND NOT EXISTS (SELECT 1 FROM oauth_codes c WHERE c.oauth_client_id = a.id)
         AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.oauth_client_id = a.id)`,
      [new Date(now.getTime() - UNUSED_KEPT_MS)],
    );
    // "mine" for an unknown address is every unknown address.
    const counts = first(
      await tx.query<{ known: number; mine: number }>(
        `SELECT (count(*) FILTER (WHERE ip_hash IS NOT NULL))::int AS known,
                (count(*) FILTER (WHERE ip_hash IS NOT DISTINCT FROM $1))::int AS mine
           FROM oauth_clients WHERE kind = 'registered' AND created_at > $2`,
        [ipHash, new Date(now.getTime() - HOUR_MS)],
      ),
    ) as { known: number; mine: number };
    const isFull = ipHash
      ? counts.mine >= REGISTRATIONS_PER_ADDRESS_PER_HOUR || counts.known >= REGISTRATIONS_PER_HOUR
      : counts.mine >= REGISTRATIONS_FROM_UNKNOWN_PER_HOUR;
    if (isFull) {
      throw tooMany('Too many apps were registered. Try again in an hour.');
    }
    const row = first(
      await tx.query<ClientRow>(
        `INSERT INTO oauth_clients (client_key, kind, name, redirect_uris, ip_hash, created_at, updated_at)
         VALUES ($1, 'registered', $2, $3, $4, $5, $5) RETURNING ${COLUMNS}`,
        [
          `rolish_app_${randomBytes(16).toString('base64url')}`,
          cleanName(client_name),
          [...new Set(uris)],
          ipHash,
          now,
        ],
      ),
    );
    return toClient(row as ClientRow);
  });
}

// --- apps described by a document at their own address ------------------------------

/** Reads one document. The default goes to the network; tests pass their own. */
export type DocumentReader = (url: URL) => Promise<TransportResponse>;

const systemResolver: HostResolver = async (host) =>
  (await lookup(host, { all: true, verbatim: true })).map(({ address, family }) => ({
    address,
    family: family === 6 ? 6 : 4,
  }));

/**
 * One https GET to an address someone else chose. The name must lead only to public
 * addresses, the connection goes to the address that was checked, redirects are not
 * followed, and size and time are limited. Nothing about the person is sent.
 */
export function createDocumentReader(
  options: { resolver?: HostResolver; transport?: Transport } = {},
): DocumentReader {
  const { resolver = systemResolver, transport = httpsTransport } = options;
  return async (url) => {
    const { address, family } = await resolvePublicAddress(url.hostname, resolver);
    return transport(url.href, {
      address,
      family,
      headers: {
        'User-Agent': 'Rolish/0.1 (reads an app description for sign-in)',
        Accept: 'application/json',
        'Accept-Encoding': 'identity',
      },
      maxBytes: DOCUMENT_MAX_BYTES,
      timeoutMs: DOCUMENT_TIMEOUT_MS,
    });
  };
}

const readFromNetwork = createDocumentReader();

const notUsable = (why: string) =>
  new OAuthProblem('invalid_client', `This app’s description cannot be used: ${why}`);

/** The address, only if it is written in the one plain form a client id may have. */
function documentUrl(key: string): URL {
  let url: URL;
  try {
    url = checkUrl(key, new URL(key).hostname);
  } catch {
    throw notUsable('its address is not a public https address.');
  }
  if (key.length > 500 || url.href !== key || url.pathname === '/' || url.search || url.hash) {
    throw notUsable('its address is not in the expected form.');
  }
  return url;
}

const documentSchema = z
  .object({
    client_id: z.string(),
    client_name: z.string().min(1).max(500),
    redirect_uris: z.array(z.string()).min(1).max(20),
    client_secret: z.undefined({ error: 'secret' }).optional(),
    token_endpoint_auth_method: z.string().optional(),
    token_endpoint_auth_methods_supported: z.array(z.string()).optional(),
  })
  .refine((doc) =>
    (
      doc.token_endpoint_auth_methods_supported ?? [doc.token_endpoint_auth_method ?? 'none']
    ).includes('none'),
  );

function parseDocument(url: URL, response: TransportResponse) {
  if (response.status !== 200) throw notUsable('its address did not return it.');
  const type = (response.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!/^application\/(?:[a-z0-9.+-]+\+)?json$/.test(type)) throw notUsable('it is not JSON.');
  let body: unknown;
  try {
    body = JSON.parse(response.body);
  } catch {
    throw notUsable('it is not JSON.');
  }
  const parsed = documentSchema.safeParse(body);
  if (!parsed.success) throw notUsable('something required is missing or not supported.');
  if (parsed.data.client_id !== url.href) throw notUsable('it describes a different app.');
  // An app may return to its own site or to the person's computer, never to a third party.
  const isOwn = (uri: string) => {
    if (!isAllowedRedirect(uri)) return false;
    const host = redirectHost(uri);
    return host === null || host === url.host;
  };
  if (!parsed.data.redirect_uris.every(isOwn)) {
    throw notUsable('it returns to an address that is not its own.');
  }
  return parsed.data;
}

/** How long the document says it may be kept, within our own limits. */
function freshSeconds(cacheControl: string | undefined): number {
  const stated = Number(/(?:^|[\s,])max-age=(\d{1,9})/i.exec(cacheControl ?? '')?.[1] ?? 0);
  return Math.min(Math.max(stated, DOCUMENT_FRESH_MIN_S), DOCUMENT_FRESH_MAX_S);
}

async function countDocumentRead(userId: number): Promise<void> {
  await inSqlTransaction(async (tx) => {
    // One at a time per person, so that many at once cannot all find room under the limit.
    await lockKey(tx, `oauth-documents:${userId}`);
    const row = first(
      await tx.query<{ used: number }>(
        `SELECT count(*)::int AS used FROM audit_logs
          WHERE actor_user_id = $1 AND action = 'assistant.app_looked_up' AND created_at > now() - interval '1 hour'`,
        [userId],
      ),
    );
    if ((row?.used ?? 0) >= DOCUMENT_READS_PER_PERSON_PER_HOUR) {
      throw tooMany('Too many apps were looked up. Try again in an hour.');
    }
    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, action) VALUES ($1, 'assistant.app_looked_up')`,
      [userId],
    );
  });
}

/**
 * The app with this id, or null when nobody registered it. A document is read only for a
 * signed-in person (`userId`), so a stranger cannot make Rolish contact addresses.
 */
export async function findClient(
  key: string,
  options: { userId: number; now?: Date; readDocument?: DocumentReader },
): Promise<Client | null> {
  const { userId, now = new Date(), readDocument = readFromNetwork } = options;
  if (!/^https?:/i.test(key)) {
    const row = await loadClient(key.slice(0, 500));
    return row?.kind === 'registered' ? toClient(row) : null;
  }
  const url = documentUrl(key);
  const known = await loadClient(url.href);
  if (known?.fresh_until && known.fresh_until > now) return toClient(known);

  await countDocumentRead(userId);
  let response: TransportResponse;
  try {
    response = await readDocument(url);
  } catch (error) {
    getLogger().warn('assistant.app_document_failed', { host: url.hostname, err: error });
    throw notUsable('its address could not be read.');
  }
  const doc = parseDocument(url, response);
  const freshUntil = new Date(
    now.getTime() + freshSeconds(response.headers['cache-control']) * 1000,
  );
  const row = first(
    await sqlPool().query<ClientRow>(
      `INSERT INTO oauth_clients (client_key, kind, name, redirect_uris, fresh_until)
       VALUES ($1, 'document', $2, $3, $4)
       ON CONFLICT (client_key) DO UPDATE
         SET name = EXCLUDED.name, redirect_uris = EXCLUDED.redirect_uris,
             fresh_until = EXCLUDED.fresh_until, updated_at = now()
       RETURNING ${COLUMNS}`,
      [url.href, cleanName(doc.client_name), [...new Set(doc.redirect_uris)], freshUntil],
    ),
  );
  return toClient(row as ClientRow);
}
