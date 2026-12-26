import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getConfig, resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { currentNotice } from '@/modules/waitlist';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { captureNotices } from '@/test/hiring';

vi.mock('@/lib/auth', () => ({ clientAddress: async () => null }));

const join = await import('./route');
const leave = await import('./leave/route');

const SITE = getConfig().waitlist.siteOrigin as string;
const fields = () => ({
  as: 'candidate',
  name: 'Asha Sample',
  email: 'asha@example.test',
  role: '',
  agree: 'yes',
  notice: currentNotice().version,
});
function request(
  body: unknown,
  over: { origin?: string | null; form?: boolean; type?: string } = {},
) {
  const headers = new Headers({
    'Content-Type':
      over.type ?? (over.form ? 'application/x-www-form-urlencoded' : 'application/json'),
  });
  const origin = over.origin === undefined ? SITE : over.origin;
  if (origin !== null) headers.set('Origin', origin);
  return new Request('http://localhost:3100/api/waitlist', {
    method: 'POST',
    headers,
    body: over.form
      ? new URLSearchParams(body as Record<string, string>)
      : typeof body === 'string'
        ? body
        : JSON.stringify(body),
  });
}
const entries = async () =>
  (await getPool().query<{ n: number }>('SELECT count(*)::int AS n FROM waitlist_entries')).rows[0]
    ?.n;

beforeEach(async () => {
  await resetDatabase();
  captureNotices();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(async () => {
  resetPorts();
  await closeDb();
});

describe('POST /api/waitlist from the website', () => {
  it('answers 202 with CORS for that site and no cookie permission', async () => {
    const response = await join.POST(request(fields()));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ asked: true });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(response.headers.get('Vary')).toBe('Origin');
    expect(await entries()).toBe(1);
  });

  it('gives the same bytes and headers for a new, a waiting and a confirmed address', async () => {
    const seen = new Set<string>();
    const ask = async () => {
      const response = await join.POST(request(fields()));
      seen.add(JSON.stringify([response.status, await response.text(), [...response.headers]]));
    };
    await ask();
    await ask();
    await getPool().query('UPDATE waitlist_entries SET confirmed_at = now()');
    await ask();
    expect(seen.size).toBe(1);
  });

  it('a plain form is sent on to a page, never told anything in the address', async () => {
    const response = await join.POST(request(fields(), { form: true }));
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe(`${getConfig().appUrl}/waitlist/sent`);
    const bad = await join.POST(request({ ...fields(), agree: '' }, { form: true }));
    expect(bad.headers.get('Location')).toBe(`${getConfig().appUrl}/waitlist/problem`);
  });

  it('says what is wrong in words, with a 400', async () => {
    const response = await join.POST(request({ ...fields(), agree: undefined }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/Tick the box/);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
  });
});

describe('from anywhere else', () => {
  it('another origin, none, or "null" is refused and gets no CORS permission', async () => {
    for (const origin of ['https://evil.example', `${SITE}.evil.example`, 'null', null]) {
      for (const form of [false, true]) {
        const response = await join.POST(request(fields(), { origin, form }));
        expect(form ? 303 : 403, String(origin)).toBe(response.status);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
      }
      expect((await leave.POST(request({ email: 'a@b.example' }, { origin }))).status).toBe(403);
    }
    expect(await entries()).toBe(0);
  });

  it('a preflight is allowed for the site only', async () => {
    const ask = (origin: string) =>
      join.OPTIONS(
        new Request('http://localhost:3100/api/waitlist', {
          method: 'OPTIONS',
          headers: { Origin: origin },
        }),
      );
    const good = ask(SITE);
    expect(good.status).toBe(204);
    expect(good.headers.get('Access-Control-Allow-Origin')).toBe(SITE);
    expect(good.headers.get('Access-Control-Allow-Methods')).toBe('POST');
    const bad = ask('https://evil.example');
    expect(bad.status).toBe(403);
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('what it will read', () => {
  it('refuses a large body, broken JSON, a list and another content type', async () => {
    for (const bad of [
      request({ ...fields(), role: 'x'.repeat(9000) }),
      request('{nope'),
      request('[1]'),
      request(fields(), { type: 'text/plain' }),
    ]) {
      expect((await join.POST(bad)).status).toBe(400);
    }
    expect(await entries()).toBe(0);
  });

  it('does not exist as a GET', () => {
    expect('GET' in join).toBe(false);
    expect('GET' in leave).toBe(false);
  });
});

describe('in production without a legal name and a contact', () => {
  it('takes nobody in and says so', async () => {
    const { PRODUCTION_ENV } = await import('@/test/config');
    const databaseUrl = getConfig().databaseUrl;
    for (const [name, value] of Object.entries(PRODUCTION_ENV)) vi.stubEnv(name, value);
    vi.stubEnv('DATABASE_URL', databaseUrl);
    vi.stubEnv('SITE_URL', SITE);
    resetConfig();
    const response = await join.POST(request({ ...fields(), notice: currentNotice().version }));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toMatch(/not open yet/);
    expect(await entries()).toBe(0);
  });
});

describe('POST /api/waitlist/leave', () => {
  it('answers alike for an address that is here and one that is not', async () => {
    await join.POST(request(fields()));
    const seen = [];
    for (const email of ['asha@example.test', 'ben@example.test']) {
      const response = await leave.POST(request({ email }));
      seen.push([response.status, await response.text()]);
    }
    expect(seen[0]).toEqual(seen[1]);
    const form = await leave.POST(request({ email: 'asha@example.test' }, { form: true }));
    expect(form.headers.get('Location')).toBe(`${getConfig().appUrl}/waitlist/sent`);
    // Asking deletes nothing: only the link in the email does.
    expect(await entries()).toBe(1);
  });
});
