import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GoogleConfig } from '@/lib/config';
import {
  FAKE_CLIENT_ID,
  FAKE_CLIENT_SECRET,
  FakeGoogle,
  READ_SCOPE,
  SEND_SCOPE,
} from '@/test/fake-google';
import { GMAIL_SCOPES, GoogleError, GoogleOAuth } from './oauth';

const REDIRECT = 'http://localhost:3100/api/gmail/callback';
const VERIFIER = 'v'.repeat(43);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const ASHA = 'asha.fictional@gmail.example';

let google: FakeGoogle;
let oauth: GoogleOAuth;
const configFor = (base: string): GoogleConfig => ({
  clientId: FAKE_CLIENT_ID,
  clientSecret: FAKE_CLIENT_SECRET,
  redirectUri: REDIRECT,
  endpoints: {
    authorize: `${base}/o/oauth2/v2/auth`,
    token: `${base}/token`,
    revoke: `${base}/revoke`,
    gmail: `${base}/gmail/v1/users/me`,
  },
});
beforeEach(async () => {
  google = await new FakeGoogle({ redirectUri: REDIRECT }).start();
  oauth = new GoogleOAuth(configFor(google.baseUrl));
});
afterEach(() => google.stop());

const connect = async () => {
  const url = oauth.authorizeUrl({ state: 'state-1', codeChallenge: CHALLENGE });
  const { code } = google.approve(url, { address: ASHA });
  return oauth.exchangeCode({ code: code!, codeVerifier: VERIFIER });
};
const failure = async (work: Promise<unknown>): Promise<GoogleError> => {
  const error = await work.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(GoogleError);
  const text = JSON.stringify(error, Object.getOwnPropertyNames(error));
  for (const secret of google.secrets) expect(text).not.toContain(secret);
  return error as GoogleError;
};

describe('Google sign-in', () => {
  it('asks for exactly the two Gmail permissions, offline, with consent and PKCE', () => {
    const url = new URL(oauth.authorizeUrl({ state: 'state-1', codeChallenge: CHALLENGE }));
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: FAKE_CLIENT_ID,
      redirect_uri: REDIRECT,
      response_type: 'code',
      scope: `${SEND_SCOPE} ${READ_SCOPE}`,
      access_type: 'offline',
      prompt: 'consent',
      state: 'state-1',
      code_challenge: CHALLENGE,
      code_challenge_method: 'S256',
    });
    expect(GMAIL_SCOPES).toEqual({ send: SEND_SCOPE, read: READ_SCOPE });
  });

  it('exchanges a code, reads the address, refreshes and revokes', async () => {
    const tokens = await connect();
    expect(tokens.scopes).toEqual([SEND_SCOPE, READ_SCOPE]);
    expect(tokens.expiresInSeconds).toBe(3599);
    expect(await oauth.mailboxAddress(tokens.accessToken)).toBe(ASHA);
    const next = await oauth.refresh(tokens.refreshToken!);
    expect(next.accessToken).not.toBe(tokens.accessToken);
    expect(await oauth.revoke(tokens.refreshToken!)).toBe('revoked');
    expect(google.hasAccess(ASHA)).toBe(false);
    expect(await oauth.revoke(tokens.refreshToken!)).toBe('already_gone');
    expect((await failure(oauth.refresh(tokens.refreshToken!))).kind).toBe('invalid_grant');
  });

  it('refuses a code with another browser’s verifier', async () => {
    const url = oauth.authorizeUrl({ state: 's', codeChallenge: CHALLENGE });
    const { code } = google.approve(url, { address: ASHA });
    const error = await failure(oauth.exchangeCode({ code: code!, codeVerifier: 'x'.repeat(43) }));
    expect(error.kind).toBe('invalid_grant');
  });

  it('tells our own mistakes, outages and nonsense apart', async () => {
    const { refreshToken, accessToken } = await connect();
    const wrong = new GoogleOAuth({ ...configFor(google.baseUrl), clientSecret: 'not-the-secret' });
    expect((await failure(wrong.refresh(refreshToken!))).kind).toBe('misconfigured');
    google.failNext(/token/, 503);
    expect((await failure(oauth.refresh(refreshToken!))).kind).toBe('unavailable');
    google.failNext(/token/, 200, { access_token: 5 });
    expect((await failure(oauth.refresh(refreshToken!))).kind).toBe('unavailable');
    google.failNext(/revoke/, 503);
    expect((await failure(oauth.revoke(refreshToken!))).kind).toBe('unavailable');
    google.failNext(/profile/, 403, { error: { errors: [{ reason: 'accessNotConfigured' }] } });
    expect((await failure(oauth.mailboxAddress(accessToken))).kind).toBe('misconfigured');
    google.failNext(/profile/, 200, { emailAddress: 'not an address' });
    expect((await failure(oauth.mailboxAddress(accessToken))).kind).toBe('unavailable');
    await google.stop();
    expect((await failure(oauth.refresh(refreshToken!))).kind).toBe('unavailable');
  });

  it('gives up on an answer that does not come', async () => {
    const { refreshToken } = await connect();
    google.refreshDelayMs = 500;
    const hasty = new GoogleOAuth(configFor(google.baseUrl), { timeoutMs: 50 });
    expect((await failure(hasty.refresh(refreshToken!))).kind).toBe('unavailable');
  });
});
