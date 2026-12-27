import { createHash, randomBytes } from 'node:crypto';
import { isInvited } from '@/lib/auth/invited';
import { getConfig } from '@/lib/config';
import { first, inSqlTransaction, lockKey, sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import {
  findClient,
  matchesRedirect,
  redirectHost,
  type Client,
  type DocumentReader,
} from './clients';
import {
  ACCESS_TTL_MS,
  CODE_TTL_MS,
  MAX_CONNECTIONS,
  REFRESH_TTL_MS,
  SCOPE_DRAFT,
  SCOPE_OFFLINE,
  SCOPE_READ,
} from './constants';
import { OAuthProblem } from './problem';

/**
 * Rolish as an OAuth 2.1 authorization server, for one resource: its own MCP address.
 * Authorization codes with PKCE S256, short access tokens, and refresh tokens that work
 * once. Codes and tokens are kept only as SHA-256 hashes (each has 256 random bits).
 */

interface At {
  now?: Date;
}
interface ReadOptions extends At {
  readDocument?: DocumentReader;
}

/** The authorization server's name: the app's own address. */
export const issuer = () => getConfig().appUrl;
/** The one resource tokens are for. */
export const mcpResource = () => `${getConfig().appUrl}/mcp`;

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;

// --- a request to connect -----------------------------------------------------------

export type ConnectRequest =
  /** Nothing about the request can be trusted, not even where to send the person back. */
  | { kind: 'refuse'; message: string }
  /** The app is known but asked for something it cannot have: it is told so. */
  | { kind: 'return'; redirectTo: string }
  | {
      kind: 'ask';
      appName: string;
      /** True when the name comes from a document at the app's own https address. */
      isChecked: boolean;
      /** The site of that document. */
      appSite: string | null;
      /** The site the person returns to; null for an app on their own computer. */
      returnsTo: string | null;
      wantsDrafts: boolean;
    };

interface Request {
  client: Client;
  redirectUri: string;
  codeChallenge: string;
  wantsDrafts: boolean;
  state: string | null;
}

function redirectWith(uri: string, values: Record<string, string | null>): string {
  const url = new URL(uri);
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) url.searchParams.set(key, value);
  }
  // RFC 9207: the app can tell which server answered.
  url.searchParams.set('iss', issuer());
  return url.href;
}

/** One value, or null when it is missing. Twice is a sign of tampering. */
function only(params: URLSearchParams, name: string): string | null {
  const values = params.getAll(name);
  if (values.length > 1) throw new OAuthProblem('invalid_request', `"${name}" is given twice.`);
  return values[0] || null;
}

const PARAMETERS = [
  'client_id',
  'redirect_uri',
  'response_type',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
];

const isOurResource = (value: string | null) =>
  value === null || value.replace(/\/$/, '') === mcpResource();

type Parsed = { refuse: string } | { redirectTo: string } | { request: Request };

async function parseRequest(userId: number, query: string, options: ReadOptions): Promise<Parsed> {
  if (query.length > 8000) return { refuse: 'The request from the app is too long.' };
  const params = new URLSearchParams(query);
  let values: Record<string, string | null>;
  let client: Client | null;
  try {
    values = Object.fromEntries(PARAMETERS.map((name) => [name, only(params, name)]));
    client = values.client_id ? await findClient(values.client_id, { userId, ...options }) : null;
  } catch (error) {
    if (error instanceof OAuthProblem) return { refuse: error.message };
    throw error;
  }
  if (!client) {
    return {
      refuse:
        'Rolish does not know the app that sent you here. Remove Rolish from the app and add it again.',
    };
  }
  const redirectUri = values.redirect_uri ?? null;
  if (!redirectUri || !matchesRedirect(client.redirectUris, redirectUri)) {
    return {
      refuse:
        'The app asked Rolish to send you to an address it had not registered, so nothing was connected.',
    };
  }
  const state = values.state ?? null;
  const back = (error: string, description: string): Parsed => ({
    redirectTo: redirectWith(redirectUri, { error, error_description: description, state }),
  });
  if (values.response_type !== 'code') {
    return back('unsupported_response_type', 'Only the response type "code" is supported.');
  }
  const codeChallenge = values.code_challenge ?? '';
  if (values.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return back('invalid_request', 'PKCE with the method S256 is required.');
  }
  if (!isOurResource(values.resource ?? null)) {
    return back('invalid_target', `This server signs people in only for ${mcpResource()}.`);
  }
  const scopes = (values.scope ?? `${SCOPE_READ} ${SCOPE_DRAFT}`).split(/\s+/).filter(Boolean);
  if (!scopes.some((scope) => [SCOPE_READ, SCOPE_DRAFT, SCOPE_OFFLINE].includes(scope))) {
    return back('invalid_scope', `Ask for ${SCOPE_READ}, ${SCOPE_DRAFT} or both.`);
  }
  return {
    request: {
      client,
      redirectUri,
      codeChallenge,
      wantsDrafts: scopes.includes(SCOPE_DRAFT),
      state,
    },
  };
}

/** What the consent screen shows for the address the app sent the person to. */
export async function readRequest(
  userId: number,
  query: string,
  options: ReadOptions = {},
): Promise<ConnectRequest> {
  const parsed = await parseRequest(userId, query, options);
  if ('refuse' in parsed) return { kind: 'refuse', message: parsed.refuse };
  if ('redirectTo' in parsed) return { kind: 'return', redirectTo: parsed.redirectTo };
  const { client, redirectUri, wantsDrafts } = parsed.request;
  const isChecked = client.kind === 'document';
  return {
    kind: 'ask',
    appName: client.name,
    isChecked,
    appSite: isChecked ? new URL(client.key).host : null,
    returnsTo: redirectHost(redirectUri),
    wantsDrafts,
  };
}

async function assertCandidate(tx: Sql, userId: number): Promise<void> {
  const row = first(
    await tx.query<{ kind: string }>(
      'SELECT kind FROM users WHERE id = $1 AND deleted_at IS NULL',
      [userId],
    ),
  );
  if (row?.kind !== 'candidate') {
    throw errors.forbidden('Only candidate accounts can connect an AI assistant.');
  }
}

/** A connection counts while it is not ended and still holds a refresh token it can use. */
export const LIVE_GRANT = `g.revoked_at IS NULL AND EXISTS (
  SELECT 1 FROM oauth_tokens t WHERE t.oauth_grant_id = g.id AND t.kind = 'refresh'
    AND t.used_at IS NULL AND t.expires_at > $2)`;

/**
 * The person pressed Approve. The request is read again from the start: nothing the
 * browser sends is taken on trust. `allowDrafts` can only take a permission away.
 */
export async function approveRequest(
  userId: number,
  query: string,
  choice: { allowDrafts: boolean },
  options: ReadOptions = {},
): Promise<{ redirectTo: string }> {
  const { now = new Date() } = options;
  const parsed = await parseRequest(userId, query, options);
  if ('refuse' in parsed) throw errors.validation(parsed.refuse);
  if ('redirectTo' in parsed) return parsed;
  const { client, redirectUri, codeChallenge, wantsDrafts, state } = parsed.request;
  const code = newToken('rolish_code_');
  await inSqlTransaction(async (tx) => {
    await assertCandidate(tx, userId);
    await lockKey(tx, `oauth-connections:${userId}`);
    const live = first(
      await tx.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM oauth_grants g WHERE g.user_id = $1 AND ${LIVE_GRANT}`,
        [userId, now],
      ),
    );
    if ((live?.total ?? 0) >= MAX_CONNECTIONS) {
      throw errors.conflict(
        `You have ${MAX_CONNECTIONS} connected apps, which is the limit. Remove one on the Connect your AI screen first.`,
      );
    }
    await tx.query(
      `INSERT INTO oauth_codes (code_hash, user_id, oauth_client_id, redirect_uri, code_challenge,
         can_draft, resource, expires_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
      [
        hashOf(code),
        userId,
        client.id,
        redirectUri,
        codeChallenge,
        wantsDrafts && choice.allowDrafts,
        mcpResource(),
        new Date(now.getTime() + CODE_TTL_MS),
        now,
      ],
    );
  });
  return { redirectTo: redirectWith(redirectUri, { code, state }) };
}

/** The person pressed Cancel: the app is told, and nothing is stored. */
export async function denyRequest(
  userId: number,
  query: string,
  options: ReadOptions = {},
): Promise<{ redirectTo: string }> {
  const parsed = await parseRequest(userId, query, options);
  if ('refuse' in parsed) throw errors.validation(parsed.refuse);
  if ('redirectTo' in parsed) return parsed;
  const { redirectUri, state } = parsed.request;
  return {
    redirectTo: redirectWith(redirectUri, {
      error: 'access_denied',
      error_description: 'The person declined.',
      state,
    }),
  };
}

// --- tokens -------------------------------------------------------------------------

export interface TokenAnswer {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const scopeText = (canDraft: boolean) => (canDraft ? `${SCOPE_READ} ${SCOPE_DRAFT}` : SCOPE_READ);

async function issueTokens(
  tx: Sql,
  grant: { id: number; canDraft: boolean },
  now: Date,
): Promise<TokenAnswer> {
  const access = newToken('rolish_at_');
  const refresh = newToken('rolish_rt_');
  await tx.query(
    `INSERT INTO oauth_tokens (oauth_grant_id, kind, token_hash, expires_at, created_at, updated_at)
     VALUES ($1, 'access', $2, $3, $6, $6), ($1, 'refresh', $4, $5, $6, $6)`,
    [
      grant.id,
      hashOf(access),
      new Date(now.getTime() + ACCESS_TTL_MS),
      hashOf(refresh),
      new Date(now.getTime() + REFRESH_TTL_MS),
      now,
    ],
  );
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_MS / 1000,
    refresh_token: refresh,
    scope: scopeText(grant.canDraft),
  };
}

type RevokeReason = 'removed' | 'by_app' | 'code_reused' | 'token_reused';

const REVOKE_ACTION: Record<RevokeReason, string> = {
  removed: 'assistant.disconnected',
  by_app: 'assistant.disconnected_by_app',
  code_reused: 'assistant.code_reused',
  token_reused: 'assistant.token_reused',
};

/** End a connection. Every token of it stops working with this one change. */
export async function endGrant(
  tx: Sql,
  grant: { id: number; userId: number },
  reason: RevokeReason,
  now: Date,
): Promise<void> {
  const { rowCount } = await tx.query(
    `UPDATE oauth_grants SET revoked_at = $2, revoke_reason = $3, updated_at = $2
      WHERE id = $1 AND revoked_at IS NULL`,
    [grant.id, now, reason],
  );
  if (!rowCount) return;
  await tx.query(
    `INSERT INTO audit_logs (actor_user_id, action, subject_type, subject_id)
     VALUES ($1, $2, 'oauth_grant', $3)`,
    [grant.userId, REVOKE_ACTION[reason], grant.id],
  );
  if (reason === 'code_reused' || reason === 'token_reused') {
    getLogger().warn(REVOKE_ACTION[reason], { grantId: grant.id, userId: grant.userId });
  }
}

const expired = (what: string) =>
  new OAuthProblem('invalid_grant', `This ${what} is not valid any more. Connect Rolish again.`);

function required(form: URLSearchParams, name: string): string {
  const value = only(form, name);
  if (!value) throw new OAuthProblem('invalid_request', `"${name}" is missing.`);
  return value;
}

/** The token endpoint: a code, or a refresh token, for a new pair of tokens. */
export async function exchangeToken(form: URLSearchParams, options: At = {}): Promise<TokenAnswer> {
  const { now = new Date() } = options;
  const grantType = required(form, 'grant_type');
  if (grantType !== 'authorization_code' && grantType !== 'refresh_token') {
    throw new OAuthProblem('unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
  const clientKey = required(form, 'client_id');
  if (!isOurResource(only(form, 'resource'))) {
    throw new OAuthProblem('invalid_target', `Tokens here are only for ${mcpResource()}.`);
  }
  // A refusal that also ends a connection must be saved, so it is returned out of the
  // transaction and thrown afterwards.
  const result =
    grantType === 'authorization_code'
      ? await exchangeCode(form, clientKey, now)
      : await refresh(form, clientKey, now);
  if (result instanceof OAuthProblem) throw result;
  return result;
}

async function exchangeCode(
  form: URLSearchParams,
  clientKey: string,
  now: Date,
): Promise<TokenAnswer | OAuthProblem> {
  const code = required(form, 'code');
  const verifier = required(form, 'code_verifier');
  const redirectUri = only(form, 'redirect_uri');
  return inSqlTransaction(async (tx) => {
    const row = first(
      await tx.query<{
        id: number;
        user_id: number;
        oauth_client_id: number;
        client_key: string;
        redirect_uri: string;
        code_challenge: string;
        can_draft: boolean;
        resource: string;
        expires_at: Date;
        oauth_grant_id: number | null;
      }>(
        `SELECT c.id, c.user_id, c.oauth_client_id, a.client_key, c.redirect_uri, c.code_challenge,
                c.can_draft, c.resource, c.expires_at, c.oauth_grant_id
           FROM oauth_codes c JOIN oauth_clients a ON a.id = c.oauth_client_id
          WHERE c.code_hash = $1 FOR UPDATE OF c`,
        [hashOf(code)],
      ),
    );
    if (!row) return expired('code');
    if (row.oauth_grant_id !== null) {
      await endGrant(tx, { id: row.oauth_grant_id, userId: row.user_id }, 'code_reused', now);
      return expired('code');
    }
    const isRight =
      row.client_key === clientKey &&
      row.expires_at > now &&
      (redirectUri === null || row.redirect_uri === redirectUri) &&
      createHash('sha256').update(verifier).digest('base64url') === row.code_challenge;
    if (!isRight) return expired('code');
    await assertCandidate(tx, row.user_id);
    const grant = first(
      await tx.query<{ id: number }>(
        `INSERT INTO oauth_grants (user_id, oauth_client_id, can_draft, resource, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
        [row.user_id, row.oauth_client_id, row.can_draft, row.resource, now],
      ),
    ) as { id: number };
    await tx.query(
      'UPDATE oauth_codes SET consumed_at = $2, oauth_grant_id = $3, updated_at = $2 WHERE id = $1',
      [row.id, now, grant.id],
    );
    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, action, subject_type, subject_id)
       VALUES ($1, 'assistant.connected', 'oauth_grant', $2)`,
      [row.user_id, grant.id],
    );
    return issueTokens(tx, { id: grant.id, canDraft: row.can_draft }, now);
  });
}

interface TokenRow {
  id: number;
  kind: 'access' | 'refresh';
  expires_at: Date;
  used_at: Date | null;
  grant_id: number;
  user_id: number;
  can_draft: boolean;
  resource: string;
  revoked_at: Date | null;
  client_key: string;
  client_name: string;
  is_open_account: boolean;
  email: string;
}

const TOKEN_SQL = `
  SELECT t.id, t.kind, t.expires_at, t.used_at, g.id AS grant_id, g.user_id, g.can_draft,
         g.resource, g.revoked_at, a.client_key, a.name AS client_name,
         (u.deleted_at IS NULL AND u.kind = 'candidate') AS is_open_account, u.email
    FROM oauth_tokens t
    JOIN oauth_grants g ON g.id = t.oauth_grant_id
    JOIN oauth_clients a ON a.id = g.oauth_client_id
    JOIN users u ON u.id = g.user_id
   WHERE t.token_hash = $1`;

async function refresh(
  form: URLSearchParams,
  clientKey: string,
  now: Date,
): Promise<TokenAnswer | OAuthProblem> {
  const token = required(form, 'refresh_token');
  const scope = only(form, 'scope');
  return inSqlTransaction(async (tx) => {
    const row = first(await tx.query<TokenRow>(`${TOKEN_SQL} FOR UPDATE OF t, g`, [hashOf(token)]));
    if (!row || row.kind !== 'refresh') return expired('sign-in');
    if (row.used_at !== null) {
      // Either the app or someone who copied the token used it before. Nobody can tell
      // which one this is, so the connection ends and the person connects again.
      await endGrant(tx, { id: row.grant_id, userId: row.user_id }, 'token_reused', now);
      return expired('sign-in');
    }
    if (
      row.client_key !== clientKey ||
      row.revoked_at !== null ||
      row.expires_at <= now ||
      !row.is_open_account ||
      !isInvited(row.email)
    ) {
      return expired('sign-in');
    }
    const allowed = [...scopeText(row.can_draft).split(' '), SCOPE_OFFLINE];
    if (scope && !scope.split(/\s+/).every((one) => one === '' || allowed.includes(one))) {
      return new OAuthProblem('invalid_scope', 'That permission was not given.');
    }
    await tx.query('UPDATE oauth_tokens SET used_at = $2, updated_at = $2 WHERE id = $1', [
      row.id,
      now,
    ]);
    return issueTokens(tx, { id: row.grant_id, canDraft: row.can_draft }, now);
  });
}

/** RFC 7009. The app ends its own connection. An unknown token is not an error. */
export async function revokeToken(form: URLSearchParams, options: At = {}): Promise<void> {
  const { now = new Date() } = options;
  const token = required(form, 'token');
  const clientKey = required(form, 'client_id');
  await inSqlTransaction(async (tx) => {
    const row = first(await tx.query<TokenRow>(`${TOKEN_SQL} FOR UPDATE OF g`, [hashOf(token)]));
    if (!row || row.client_key !== clientKey) return;
    await endGrant(tx, { id: row.grant_id, userId: row.user_id }, 'by_app', now);
  });
}

export interface Access {
  userId: number;
  grantId: number;
  clientKey: string;
  appName: string;
  canDraft: boolean;
  resource: string;
  expiresAt: Date;
}

/** Whose access token this is, or null when it is not a live access token. */
export async function verifyAccessToken(token: string, options: At = {}): Promise<Access | null> {
  const { now = new Date() } = options;
  const row = first(await sqlPool().query<TokenRow>(TOKEN_SQL, [hashOf(token)]));
  if (
    !row ||
    row.kind !== 'access' ||
    row.revoked_at !== null ||
    row.expires_at <= now ||
    !row.is_open_account ||
    !isInvited(row.email)
  ) {
    return null;
  }
  return {
    userId: row.user_id,
    grantId: row.grant_id,
    clientKey: row.client_key,
    appName: row.client_name,
    canDraft: row.can_draft,
    resource: row.resource,
    expiresAt: row.expires_at,
  };
}
