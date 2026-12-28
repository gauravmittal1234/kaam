import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { makePdf } from '@/test/pdf';
import { addCompany, addOpenRole } from '@/test/roles';
import { APPLICATION_TABLES } from '@/test/tables';
import { createTestUser } from '@/test/users';
import { POST } from './route';

const MARK = 'zanzibar';
const RESUME = [
  'Experience',
  `Led pricing for 3 markets at the ${MARK} office of Lantern Labs`,
  'Ran 40 A/B tests a year with two analysts and a designer',
  'Wrote to asha.sample@example.test and called +91 98765 43210 for orders',
];
const POSTING = 'What you will do:\n• Run pricing for new payment methods';

let folder: string;
let written: string[];
let visitor = 0;
let role: number;

function setting(preview: string, resume: string) {
  vi.stubEnv('PREVIEW_ENABLED', preview);
  vi.stubEnv('PREVIEW_RESUME_ENABLED', resume);
  resetConfig();
}
const describeRole = (id: number, text = POSTING) =>
  getPool().query('UPDATE roles SET description_text = $2 WHERE id = $1', [id, text]);

function ask(
  parts: { file?: Uint8Array; text?: string; roles?: unknown[] },
  headers: Record<string, string> = {},
) {
  const body = new FormData();
  for (const id of parts.roles ?? [role]) body.append('role', String(id));
  if (parts.file)
    body.set('file', new File([parts.file as Uint8Array<ArrayBuffer>], `${MARK}.pdf`));
  if (parts.text !== undefined) body.set('text', parts.text);
  return POST(
    new Request('http://localhost:3100/api/preview/resume', {
      method: 'POST',
      body,
      headers: {
        origin: 'http://localhost:3100',
        host: 'localhost:3100',
        'x-forwarded-for': `203.0.113.${visitor}`,
        ...headers,
      },
    }),
  );
}
const answerOf = async (response: Response) => ({
  status: response.status,
  ...((await response.json()) as {
    ideas?: { roleId: number; pairs: unknown[] }[];
    error?: string;
  }),
});

/** Every row of every table, as text. */
async function everything(): Promise<string> {
  const { rows } = await getPool().query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`,
  );
  expect(rows.length).toBeGreaterThanOrEqual(APPLICATION_TABLES.length);
  const all: string[] = [];
  for (const { name } of rows) {
    const { rows: found } = await getPool().query(
      `SELECT t::text AS row FROM "${name}" t ORDER BY 1`,
    );
    all.push(name, ...found.map((each) => each.row as string));
  }
  return all.join('\n');
}

beforeEach(async () => {
  await resetDatabase();
  visitor += 1;
  folder = mkdtempSync(join(tmpdir(), 'rolish-first-idea-'));
  vi.stubEnv('STORAGE_DIR', folder);
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  vi.stubEnv('LOG_LEVEL', 'debug');
  setting('1', '1');
  resetPorts();
  role = await addOpenRole({ companyId: await addCompany('Lantern (fictional)'), title: 'PM' });
  await describeRole(role);
  written = [];
  for (const stream of [process.stdout, process.stderr])
    vi.spyOn(stream, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetConfig();
  resetPorts();
  rmSync(folder, { recursive: true, force: true });
});
afterAll(() => closeDb());

describe('a visitor’s resume', () => {
  it.each([
    ['0', '1'],
    ['1', '0'],
    ['', ''],
  ])('is refused unread while a setting is off (%s, %s)', async (preview, resume) => {
    setting(preview, resume);
    const body = new ReadableStream(
      {
        pull() {
          throw new Error('read');
        },
      },
      { highWaterMark: 0 },
    );
    const request = new Request('http://localhost:3100/api/preview/resume', {
      method: 'POST',
      body,
      headers: { origin: 'http://localhost:3100', host: 'localhost:3100' },
      duplex: 'half',
    } as RequestInit);
    expect((await POST(request)).status).toBe(404);
    expect(request.bodyUsed).toBe(false);
  });

  it('is compared with the job, and leaves nothing behind', async () => {
    const before = await everything();
    const asFile = await ask({ file: makePdf(RESUME) });
    expect(asFile.headers.get('cache-control')).toBe('private, no-store');
    const expected = {
      status: 200,
      ideas: [
        {
          roleId: role,
          pairs: [
            {
              skill: 'pricing',
              shared: { need: 'pricing', yours: 'pricing' },
              need: 'Run pricing for new payment methods',
              yours: RESUME[1],
            },
          ],
          opening: `Your post says “Run pricing for new payment methods”. I led ${RESUME[1]?.slice(4)}.`,
        },
      ],
    };
    expect(await answerOf(asFile)).toEqual(expected);
    expect(await answerOf(await ask({ text: RESUME.join('\n') }))).toEqual(expected);
    // Nor when it goes wrong.
    await getPool().query('ALTER TABLE roles RENAME TO roles_away');
    try {
      expect(await answerOf(await ask({ text: RESUME.join('\n') }))).toEqual({
        status: 500,
        error: 'Something went wrong. Try again.',
      });
    } finally {
      await getPool().query('ALTER TABLE roles_away RENAME TO roles');
    }
    expect((await ask({ file: new TextEncoder().encode(`%PDF- ${MARK}`) })).status).toBe(400);

    expect(await everything()).toBe(before);
    expect(readdirSync(folder)).toEqual([]);
    const log = written.join('');
    // The fault was written down, and nothing of the resume with it.
    expect(log).toContain('preview.resume_failed');
    for (const word of [MARK, 'Lantern Labs', 'asha', '98765', 'analysts'])
      expect(log).not.toContain(word);
  });

  it('is compared only with open jobs that anyone may see', async () => {
    const asha = await createTestUser('asha');
    const good = await addCompany('Harbour (fictional)');
    const secret = await addCompany('Secret (fictional)', { createdBy: asha });
    await getPool().query('UPDATE companies SET is_private = true WHERE id = $1', [secret]);
    const held = await addCompany('Unreviewed (fictional)', { createdBy: asha });
    const own = await addOpenRole({ companyId: good, title: 'Added by Asha' });
    await getPool().query(
      `UPDATE roles SET owner_user_id = $2, provider = 'added', india_fit = 'elsewhere' WHERE id = $1`,
      [own, asha],
    );
    const hidden = [
      own,
      await addOpenRole({ companyId: secret, title: 'PM' }),
      await addOpenRole({ companyId: held, title: 'PM' }),
      await addOpenRole({ companyId: good, title: 'PM', isClosed: true }),
    ];
    for (const id of hidden) await describeRole(id);
    const { status, ideas } = await answerOf(
      await ask({ text: RESUME.join('\n'), roles: [...hidden, role] }),
    );
    expect(status).toBe(200);
    expect(ideas?.map((idea) => idea.roleId)).toEqual([role]);
  });

  it('is refused from another site, too large, too often, or with no job', async () => {
    const text = RESUME.join('\n');
    expect((await ask({ text }, { origin: 'https://elsewhere.test' })).status).toBe(403);
    expect(await answerOf(await ask({ file: new Uint8Array(5 * 1024 * 1024 + 1) }))).toMatchObject({
      status: 400,
      error: expect.stringContaining('over 5 MB'),
    });
    for (const roles of [[], ['x'], [1, 2, 3, 4, 5, 6], [-1]])
      expect((await ask({ text, roles })).status).toBe(400);
    expect(
      await answerOf(
        await ask({ text: `Summary\n${'A kind person who likes shops. '.repeat(9)}` }),
      ),
    ).toMatchObject({
      status: 400,
      error: expect.stringContaining('found no list of skills'),
    });
    for (let i = 0; i < 4; i += 1) expect((await ask({ text })).status).toBe(200);
    expect(await answerOf(await ask({ text }))).toMatchObject({
      status: 429,
      error: expect.stringContaining('ten minutes'),
    });
    visitor += 100;
    expect((await ask({ text })).status).toBe(200);
  });

  it('is turned away while too many are in hand, and taken again after', async () => {
    const close: (() => void)[] = [];
    const slow = (from: number) =>
      POST(
        new Request('http://localhost:3100/api/preview/resume', {
          method: 'POST',
          body: new ReadableStream({ start: (stream) => void close.push(() => stream.close()) }),
          headers: {
            origin: 'http://localhost:3100',
            host: 'localhost:3100',
            'x-forwarded-for': `198.51.100.${from}`,
          },
          duplex: 'half',
        } as RequestInit),
      );
    const text = RESUME.join('\n');
    const mine = { 'x-forwarded-for': '198.51.100.1' };
    const held = [slow(1), slow(1), slow(1)];
    expect((await ask({ text }, mine)).status).toBe(429);
    expect((await ask({ text })).status).toBe(200);
    held.push(slow(2), slow(2), slow(2));
    expect(await answerOf(await ask({ text }))).toMatchObject({
      status: 429,
      error: expect.stringContaining('Many people'),
    });
    close.forEach((end) => end());
    expect((await Promise.all(held)).map((each) => each.status)).toEqual(Array(6).fill(400));
    expect((await ask({ text }, mine)).status).toBe(200);
  });
});
