import { resetConfig } from '@/lib/config';
import { createSession } from '@/lib/auth/sessions';
import { finishConnect, startConnect } from '@/modules/mailbox';
import { resetPorts } from '@/ports/registry';
import { FAKE_CLIENT_ID, FAKE_CLIENT_SECRET, FakeGoogle } from './fake-google';

const REDIRECT = 'http://localhost:3100/api/gmail/callback';
const NAMES = [
  'MAIL_ADAPTER',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_TEST_BASE_URL',
  'APP_URL',
] as const;

/** Start a stand-in for Google and point this process at it. Call `stop()` afterwards. */
export async function useFakeGoogle(): Promise<{ google: FakeGoogle; stop: () => Promise<void> }> {
  const before = NAMES.map((name) => [name, process.env[name]] as const);
  const google = await new FakeGoogle({ redirectUri: REDIRECT }).start();
  Object.assign(process.env, {
    MAIL_ADAPTER: 'gmail',
    GOOGLE_CLIENT_ID: FAKE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: FAKE_CLIENT_SECRET,
    GOOGLE_TEST_BASE_URL: google.baseUrl,
    APP_URL: 'http://localhost:3100',
  });
  resetConfig();
  resetPorts();
  return {
    google,
    stop: async () => {
      for (const [name, value] of before) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      resetConfig();
      resetPorts();
      await google.stop();
    },
  };
}

/** Go through the whole connect flow as that person. */
export async function connectMailbox(
  google: FakeGoogle,
  userId: number,
  address: string,
  options: { scopes?: string[]; now?: Date } = {},
) {
  const { token: sessionToken } = await createSession(userId);
  const at = options.now ? { now: options.now } : {};
  const { url, browserToken } = await startConnect({
    userId,
    sessionToken,
    returnTo: '/preferences',
    ...at,
  });
  const query = google.approve(url, {
    address,
    ...(options.scopes ? { scopes: options.scopes } : {}),
  });
  return finishConnect({ userId, sessionToken, browserToken, query, ...at });
}
