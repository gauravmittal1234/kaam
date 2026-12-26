/*
 * Written against Google's published documentation and run only against a stand-in
 * (src/test/fake-google.ts). See docs/GMAIL_TEST.md for the first real run.
 *   https://developers.google.com/identity/protocols/oauth2/web-server
 *   https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile
 */
import { z } from 'zod';
import type { GoogleConfig } from '@/lib/config';

/** The only two permissions Rolish asks for. Google has no narrower one for reading a thread. */
export const GMAIL_SCOPES = {
  send: 'https://www.googleapis.com/auth/gmail.send',
  read: 'https://www.googleapis.com/auth/gmail.readonly',
} as const;

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * invalid_grant: the code or refresh token no longer works; the person must connect again.
 * misconfigured: our client, redirect address or project is set up wrongly.
 * unavailable: no answer, or none that can be used. Trying later may work.
 */
export type GoogleErrorKind = 'invalid_grant' | 'misconfigured' | 'unavailable';

const WORDS: Record<GoogleErrorKind, string> = {
  invalid_grant: 'Google no longer accepts this connection.',
  misconfigured: 'Google refused this app’s own settings.',
  unavailable: 'Google could not be reached or did not give a usable answer.',
};

/** Carries a kind and, when Google gave one, its short reason code. Never a token or an answer. */
export class GoogleError extends Error {
  constructor(
    readonly kind: GoogleErrorKind,
    readonly reason: string | null = null,
  ) {
    super(reason ? `${WORDS[kind]} (${reason})` : WORDS[kind]);
    this.name = 'GoogleError';
  }
}

/** Reason codes that are safe to repeat in a log. Anything else Google says is dropped. */
const MISCONFIGURED = new Set([
  'invalid_client',
  'unauthorized_client',
  'redirect_uri_mismatch',
  'org_internal',
  'deleted_client',
  'accessNotConfigured',
  'SERVICE_DISABLED',
]);

const tokenText = z.string().min(1).max(4000);
const tokenSchema = z.object({
  access_token: tokenText,
  expires_in: z.number().int().positive(),
  refresh_token: tokenText.optional(),
  scope: z.string().optional(),
});
const oauthErrorSchema = z.object({ error: z.string() });
const apiErrorSchema = z.object({
  error: z.object({
    errors: z.array(z.object({ reason: z.string().optional() })).optional(),
    details: z.array(z.looseObject({ reason: z.string().optional() })).optional(),
  }),
});
const profileSchema = z.object({
  emailAddress: z
    .string()
    .max(320)
    .regex(/^[^\s@<>]+@[^\s@<>]+$/),
});

export interface GoogleTokens {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string | null;
  /** What was granted. Null when Google did not say. */
  scopes: string[] | null;
}

export class GoogleOAuth {
  private readonly timeoutMs: number;

  constructor(
    private readonly google: GoogleConfig,
    options: { timeoutMs?: number } = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Where the browser goes to ask the person. Holds nothing secret: state is single-use. */
  authorizeUrl(input: { state: string; codeChallenge: string }): string {
    const url = new URL(this.google.endpoints.authorize);
    url.search = new URLSearchParams({
      client_id: this.google.clientId,
      redirect_uri: this.google.redirectUri,
      response_type: 'code',
      scope: `${GMAIL_SCOPES.send} ${GMAIL_SCOPES.read}`,
      // "offline" with "consent" is what makes Google give a refresh token every time.
      access_type: 'offline',
      prompt: 'consent',
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    }).toString();
    return url.toString();
  }

  exchangeCode(input: { code: string; codeVerifier: string }): Promise<GoogleTokens> {
    return this.token({
      grant_type: 'authorization_code',
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: this.google.redirectUri,
    });
  }

  refresh(refreshToken: string): Promise<GoogleTokens> {
    return this.token({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  /** End the access this token stands for. Google ends all of that account's access to us. */
  async revoke(token: string): Promise<'revoked' | 'already_gone'> {
    const { status, json } = await this.call(this.google.endpoints.revoke, {
      form: { token },
    });
    if (status === 200) return 'revoked';
    const reason = oauthErrorSchema.safeParse(json).data?.error;
    if (status === 400 && (reason === 'invalid_token' || reason === 'invalid_grant')) {
      return 'already_gone';
    }
    throw new GoogleError('unavailable');
  }

  /** The address of the mailbox this token opens, in lower case. */
  async mailboxAddress(accessToken: string): Promise<string> {
    const { status, json } = await this.call(`${this.google.endpoints.gmail}/profile`, {
      bearer: accessToken,
    });
    if (status === 200) {
      const parsed = profileSchema.safeParse(json);
      if (parsed.success) return parsed.data.emailAddress.toLowerCase();
      throw new GoogleError('unavailable');
    }
    const error = apiErrorSchema.safeParse(json).data?.error;
    const reason = [...(error?.errors ?? []), ...(error?.details ?? [])]
      .map((item) => item.reason ?? '')
      .find((item) => MISCONFIGURED.has(item));
    throw reason ? new GoogleError('misconfigured', reason) : new GoogleError('unavailable');
  }

  private async token(fields: Record<string, string>): Promise<GoogleTokens> {
    const { status, json } = await this.call(this.google.endpoints.token, {
      form: {
        client_id: this.google.clientId,
        client_secret: this.google.clientSecret,
        ...fields,
      },
    });
    if (status === 200) {
      const parsed = tokenSchema.safeParse(json);
      if (!parsed.success) throw new GoogleError('unavailable');
      return {
        accessToken: parsed.data.access_token,
        expiresInSeconds: parsed.data.expires_in,
        refreshToken: parsed.data.refresh_token ?? null,
        scopes: parsed.data.scope?.split(/\s+/).filter(Boolean) ?? null,
      };
    }
    const reason = oauthErrorSchema.safeParse(json).data?.error ?? '';
    if (status < 500 && reason === 'invalid_grant') throw new GoogleError('invalid_grant');
    if (status < 500 && MISCONFIGURED.has(reason)) throw new GoogleError('misconfigured', reason);
    throw new GoogleError('unavailable');
  }

  private async call(
    url: string,
    input: { form?: Record<string, string>; bearer?: string },
  ): Promise<{ status: number; json: unknown }> {
    try {
      const response = await fetch(url, {
        method: input.form ? 'POST' : 'GET',
        headers: {
          Accept: 'application/json',
          ...(input.bearer ? { Authorization: `Bearer ${input.bearer}` } : {}),
        },
        ...(input.form ? { body: new URLSearchParams(input.form) } : {}),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const text = await response.text();
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        // Revoke answers with an empty body; anything else unreadable is handled by status.
      }
      return { status: response.status, json };
    } catch {
      // The cause is dropped on purpose: it could quote the request.
      throw new GoogleError('unavailable');
    }
  }
}
