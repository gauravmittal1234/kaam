import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { isAppError, toPublicError } from '@/lib/errors';
import { readBodyWithin } from '@/lib/http/api';
import { getLogger } from '@/lib/logger';
import { registerClient } from './clients';
import { SCOPE_DRAFT, SCOPE_OFFLINE, SCOPE_READ } from './constants';
import { exchangeToken, issuer, mcpResource, revokeToken } from './oauth';
import { OAuthProblem } from './problem';
import { SWITCHED_OFF } from './server';

/** The sign-in addresses apps call, and the two documents that tell them where these are. */

const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };
const BODY = { maxBytes: 32 * 1024, tooBig: 'The request is too large.' };

async function answer(work: () => Promise<Response>): Promise<Response> {
  const problem = (error: string, description: string, status: number) =>
    Response.json({ error, error_description: description }, { status, headers: NO_STORE });
  if (!getConfig().mcp.isEnabled) return problem('temporarily_unavailable', SWITCHED_OFF, 503);
  try {
    return await work();
  } catch (error) {
    if (error instanceof OAuthProblem) return problem(error.code, error.message, error.status);
    if (isAppError(error) && error.code !== 'internal') {
      return problem('invalid_request', error.message, 400);
    }
    getLogger().error('assistant.oauth_failed', { err: error });
    return problem('server_error', toPublicError(error).message, 500);
  }
}

const readText = async (request: Request) =>
  new TextDecoder().decode(await readBodyWithin(request, BODY));

async function readForm(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded') {
    throw new OAuthProblem('invalid_request', 'Send application/x-www-form-urlencoded.');
  }
  return new URLSearchParams(await readText(request));
}

export const handleRegister = (request: Request) =>
  answer(async () => {
    let input: unknown;
    try {
      input = JSON.parse(await readText(request));
    } catch {
      throw new OAuthProblem('invalid_client_metadata', 'The registration could not be read.');
    }
    const ip = clientAddressFrom(
      request.headers.get('x-forwarded-for'),
      getConfig().trustedProxyHops,
    );
    const now = new Date();
    const client = await registerClient(input, { ip, now });
    return Response.json(
      {
        client_id: client.key,
        client_id_issued_at: Math.floor(now.getTime() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
      { status: 201, headers: NO_STORE },
    );
  });

export const handleToken = (request: Request) =>
  answer(async () =>
    Response.json(await exchangeToken(await readForm(request)), { headers: NO_STORE }),
  );

export const handleRevoke = (request: Request) =>
  answer(async () => {
    await revokeToken(await readForm(request));
    return new Response(null, { status: 200, headers: NO_STORE });
  });

/** Public facts, the same for everyone: any page may read them. */
const publicJson = (body: object) =>
  Response.json(body, {
    headers: { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' },
  });

/** RFC 9728. */
export const resourceMetadata = () =>
  answer(async () =>
    publicJson({
      resource: mcpResource(),
      resource_name: getConfig().appName,
      authorization_servers: [issuer()],
      scopes_supported: [SCOPE_READ, SCOPE_DRAFT],
      bearer_methods_supported: ['header'],
    }),
  );

/** RFC 8414. */
export const serverMetadata = () =>
  answer(async () => {
    const at = (path: string) => `${issuer()}${path}`;
    return publicJson({
      issuer: issuer(),
      authorization_endpoint: at('/oauth/authorize'),
      token_endpoint: at('/oauth/token'),
      registration_endpoint: at('/oauth/register'),
      revocation_endpoint: at('/oauth/revoke'),
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      scopes_supported: [SCOPE_READ, SCOPE_DRAFT, SCOPE_OFFLINE],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });
