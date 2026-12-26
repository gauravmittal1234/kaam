import { createHash, randomBytes } from 'node:crypto';
import { getConfig } from '@/lib/config';
import { registerClient, type Client } from './clients';
import { approveRequest, exchangeToken, type TokenAnswer } from './oauth';

/** Helpers for this module's tests: a fictional assistant app and its sign-in. */

export const CALLBACK = 'http://127.0.0.1:49152/callback';
export const VERIFIER = randomBytes(32).toString('base64url');
export const challengeOf = (verifier: string) =>
  createHash('sha256').update(verifier).digest('base64url');
export const resource = () => `${getConfig().appUrl}/mcp`;

export const registerApp = (name = 'Test Assistant', now?: Date): Promise<Client> =>
  registerClient(
    { client_name: name, redirect_uris: ['http://127.0.0.1/callback'] },
    { ip: null, now },
  );

/** The address-bar part of a request to connect. `null` leaves a value out. */
export function queryFor(client: Client, change: Record<string, string | null> = {}): string {
  const values: Record<string, string | null> = {
    response_type: 'code',
    client_id: client.key,
    redirect_uri: CALLBACK,
    code_challenge: challengeOf(VERIFIER),
    code_challenge_method: 'S256',
    state: 'state-1',
    scope: 'rolish:read rolish:draft offline_access',
    resource: resource(),
    ...change,
  };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== null) query.set(key, value);
  return query.toString();
}

export function codeForm(
  client: Client,
  code: string,
  change: Record<string, string | null> = {},
): URLSearchParams {
  const form = new URLSearchParams();
  const values: Record<string, string | null> = {
    grant_type: 'authorization_code',
    code,
    client_id: client.key,
    redirect_uri: CALLBACK,
    code_verifier: VERIFIER,
    resource: resource(),
    ...change,
  };
  for (const [key, value] of Object.entries(values)) if (value !== null) form.set(key, value);
  return form;
}

export async function approvedCode(
  userId: number,
  client: Client,
  options: { allowDrafts?: boolean; now?: Date } = {},
): Promise<string> {
  const { allowDrafts = true, now } = options;
  const { redirectTo } = await approveRequest(userId, queryFor(client), { allowDrafts }, { now });
  return new URL(redirectTo).searchParams.get('code') ?? '';
}

/** Take one person through approval and the exchange. */
export async function connect(
  userId: number,
  options: { client?: Client; allowDrafts?: boolean; now?: Date } = {},
): Promise<TokenAnswer & { client: Client }> {
  const client = options.client ?? (await registerApp());
  const code = await approvedCode(userId, client, options);
  return { ...(await exchangeToken(codeForm(client, code), { now: options.now })), client };
}
