import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as message } from '@/app/api/panel/v1/message/route';
import { POST as pair } from '@/app/api/panel/v1/pair/route';
import { POST as person } from '@/app/api/panel/v1/person/route';
import { POST as revoke } from '@/app/api/panel/v1/revoke/route';
import { POST as save } from '@/app/api/panel/v1/save/route';
import { resetConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { sqlPool } from '@/lib/db/tx';
import { deleteAllConnections, importConnections, listConnections } from '@/modules/network';
import { authenticateToken } from '@/modules/notetaker/pairing';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { setUpPitchWorld } from '@/test/pitch';
import { createTestUser } from '@/test/users';
import { createPanelCode, listPanelBrowsers, removePanelBrowser } from './index';
import * as queries from './queries';
import { authenticatePanel, runPanelUpkeep } from './pairing';

type Route = (request: Request) => Promise<Response>;
const PROFILE = 'https://www.linkedin.com/in/meera-sample-1';

beforeEach(async () => {
  process.env.TRUSTED_PROXY_HOPS = '1';
  resetConfig();
  await resetDatabase();
  useTestPorts();
});
afterEach(() => {
  delete process.env.TRUSTED_PROXY_HOPS;
  delete process.env.INVITED_EMAILS;
  resetConfig();
  resetPorts();
  vi.restoreAllMocks();
});
afterAll(() => closeDb());

async function call(route: Route, body: unknown, token?: string, address = '203.0.113.9') {
  const response = await route(
    new Request('https://rolish.test/api/panel', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': address,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  const data = (await response.json()) as Record<string, never>;
  return { status: response.status, data: data as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function connect(userId: number): Promise<string> {
  const { code } = await createPanelCode(userId);
  const { data } = await call(pair, { code, deviceLabel: 'Chrome on Mac' });
  return data.token as string;
}

describe('connecting a browser', () => {
  it('trades a code for a token once, and "Disconnect" ends it', async () => {
    const asha = await createTestUser('asha');
    const { code } = await createPanelCode(asha);
    const first = await call(pair, { code, deviceLabel: 'Chrome on Mac' });
    expect(first.status).toBe(200);
    expect((await call(pair, { code, deviceLabel: 'x' })).data.error.code).toBe(
      'pairing_code_invalid',
    );
    const token = first.data.token as string;
    expect(await listPanelBrowsers(asha)).toMatchObject([{ deviceLabel: 'Chrome on Mac' }]);
    expect((await call(person, { profileUrl: PROFILE }, token)).status).toBe(200);
    expect((await call(revoke, {}, token)).data).toEqual({ revoked: true });
    expect((await call(person, { profileUrl: PROFILE }, token)).status).toBe(401);
  });

  it('refuses an old code, one replaced by a newer one, and a sixth guess', async () => {
    const asha = await createTestUser('asha');
    const old = await createPanelCode(asha, { now: new Date(Date.now() - 11 * 60_000) });
    expect((await call(pair, { code: old.code, deviceLabel: 'x' })).status).toBe(400);
    const replaced = await createPanelCode(asha);
    const good = await createPanelCode(asha);
    expect((await call(pair, { code: replaced.code, deviceLabel: 'x' })).status).toBe(400);
    for (let i = 0; i < 3; i += 1) await call(pair, { code: 'ABCDEFGH', deviceLabel: 'x' });
    const locked = await call(pair, { code: good.code, deviceLabel: 'x' });
    expect(locked).toMatchObject({ status: 429, data: { error: { code: 'pairing_locked' } } });
    // Somebody at another address is not held up.
    const other = await call(pair, { code: good.code, deviceLabel: 'x' }, undefined, '203.0.113.8');
    expect(other.status).toBe(200);
  });

  it('gives a token that opens nothing of the notetaker’s, and stops after 90 days', async () => {
    const token = await connect(await createTestUser('asha'));
    await expect(authenticateToken(`Bearer ${token}`)).rejects.toMatchObject({
      code: 'unauthorised',
    });
    const later = new Date(Date.now() + 91 * 86_400_000);
    await expect(authenticatePanel(`Bearer ${token}`, { now: later })).rejects.toMatchObject({
      code: 'unauthorised',
    });
  });

  it('clears out used-up codes, old wrong tries and dead tokens, and nothing else', async () => {
    const asha = await createTestUser('asha');
    const token = await connect(asha);
    await createPanelCode(asha);
    await call(pair, { code: 'ABCDEFGH', deviceLabel: 'x' });
    const count = async () =>
      (
        await sqlPool().query<{ n: string }>(
          `SELECT concat_ws(',', (SELECT count(*) FROM panel_pairing_codes),
             (SELECT count(*) FROM panel_pairing_failures), (SELECT count(*) FROM panel_tokens)) AS n`,
        )
      ).rows[0]?.n;
    await runPanelUpkeep();
    expect(await count()).toBe('1,1,1');
    await runPanelUpkeep(new Date(Date.now() + 2 * 86_400_000));
    expect(await count()).toBe('0,0,1');
    expect((await call(person, { profileUrl: PROFILE }, token)).status).toBe(200);
    await runPanelUpkeep(new Date(Date.now() + 121 * 86_400_000));
    expect(await count()).toBe('0,0,0');
  });

  it('is for candidates, each with their own browsers', async () => {
    const hiring = await createTestUser('priya', 'hiring');
    await expect(createPanelCode(hiring)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(listPanelBrowsers(hiring)).rejects.toMatchObject({ code: 'forbidden' });
    const asha = await createTestUser('asha');
    await connect(asha);
    const [browser] = await listPanelBrowsers(asha);
    const id = (browser as { id: number }).id;
    await expect(removePanelBrowser(hiring, id)).rejects.toMatchObject({ code: 'forbidden' });
    const other = await createTestUser('other');
    await expect(removePanelBrowser(other, id)).rejects.toMatchObject({ code: 'not_found' });
    await removePanelBrowser(asha, id);
    expect(await listPanelBrowsers(asha)).toEqual([]);
  });

  it('stops at once when the person is taken off the private list', async () => {
    const token = await connect(await createTestUser('asha'));
    process.env.INVITED_EMAILS = 'somebody.else@example.com';
    resetConfig();
    expect((await call(person, { profileUrl: PROFILE }, token)).status).toBe(401);
  });

  it('stores neither the code nor the token', async () => {
    const asha = await createTestUser('asha');
    const token = await connect(asha);
    const { code } = await createPanelCode(asha);
    const { rows } = await sqlPool().query(
      'SELECT row_to_json(t)::text AS t FROM panel_tokens t UNION ALL SELECT row_to_json(c)::text FROM panel_pairing_codes c',
    );
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(JSON.stringify(rows)).not.toContain(code);
  });
});

describe('beside a profile', () => {
  it('adds someone by hand, shows the matches at their company and writes the message', async () => {
    const world = await setUpPitchWorld();
    const token = await connect(world.asha);
    const { rows } = await sqlPool().query<{ title: string; name: string }>(
      'SELECT r.title, c.name FROM roles r JOIN companies c ON c.id = r.company_id WHERE r.id = $1',
      [world.roleId],
    );
    const role = rows[0] as { title: string; name: string };

    const before = await call(person, { profileUrl: `${PROFILE}/?trk=abc` }, token);
    expect(before.data).toMatchObject({ person: null, jobs: [], companies: [role.name] });

    const nameless = await call(save, { profileUrl: PROFILE, company: role.name }, token);
    expect(nameless).toMatchObject({
      status: 400,
      data: { error: { code: 'invalid_request', message: 'Type this person’s name.' } },
    });

    const saved = await call(
      save,
      { profileUrl: PROFILE, name: 'Meera Sample', company: role.name, position: 'Recruiter' },
      token,
    );
    expect(saved.data).toMatchObject({
      person: { name: 'Meera Sample', companyName: role.name, position: 'Recruiter' },
      jobs: [{ roleId: world.roleId, title: role.title, pitchId: null }],
    });
    const personId = saved.data.person.id as number;
    const text = await call(message, { personId, kind: 'referral', roleId: world.roleId }, token);
    expect(text.data.text).toContain('Hi Meera,');
    expect(text.data.text).toContain(role.title);
    const plain = await call(message, { personId, kind: 'advice', roleId: null }, token);
    expect(plain.data.text).not.toContain(role.title);
    const strange = await call(message, { personId, kind: 'advice', roleId: 999_999 }, token);
    expect(strange.status).toBe(404);

    // A role outside what the candidate asked for is not offered, unless they saved it.
    const outside = (state: string) =>
      sqlPool().query(
        'UPDATE role_matches SET is_outside_preferences = true, state = $2 WHERE user_id = $1',
        [world.asha, state],
      );
    await outside('new');
    expect((await call(person, { profileUrl: PROFILE }, token)).data.jobs).toEqual([]);
    await outside('saved');
    expect((await call(person, { profileUrl: PROFILE }, token)).data.jobs).toHaveLength(1);

    // A company the candidate typed another way, or that nobody has checked yet, still counts.
    await sqlPool().query('UPDATE companies SET reviewed_at = NULL');
    const loose = { profileUrl: PROFILE, company: `${role.name.toUpperCase()} Pvt. Ltd.` };
    expect((await call(save, loose, token)).data.jobs).toHaveLength(1);

    // A second visit finds them, and a correction does not add them twice.
    await call(save, { profileUrl: PROFILE, company: 'Elsewhere Labs' }, token);
    const again = await call(person, { profileUrl: PROFILE }, token);
    expect(again.data).toMatchObject({
      person: { id: personId, name: 'Meera Sample', companyName: 'Elsewhere Labs' },
      jobs: [],
    });
    expect((await listConnections(world.asha, {})).total).toBe(1);
  });

  it('keeps someone added by hand when a file without them is uploaded, until all are deleted', async () => {
    const asha = await createTestUser('asha');
    const token = await connect(asha);
    await call(save, { profileUrl: PROFILE, name: 'Meera Sample', company: 'Kite Labs' }, token);
    const file = path.resolve(process.cwd(), 'src/test/fixtures/connections-old-format.csv');
    await importConnections(asha, new Uint8Array(readFileSync(file)));
    const { rows } = await sqlPool().query<{ isInLatestExport: boolean }>(
      'SELECT is_in_latest_export AS "isInLatestExport" FROM connections WHERE profile_url = $1',
      [PROFILE],
    );
    expect(rows).toEqual([{ isInLatestExport: true }]);
    await deleteAllConnections(asha);
    expect((await call(person, { profileUrl: PROFILE }, token)).data.person).toBeNull();
  });

  it('keeps a typed job title through a new file, and lets it be cleared', async () => {
    const asha = await createTestUser('asha');
    const token = await connect(asha);
    const file = path.resolve(process.cwd(), 'src/test/fixtures/connections-old-format.csv');
    const upload = () => importConnections(asha, new Uint8Array(readFileSync(file)));
    await upload();
    const { items } = await listConnections(asha, {});
    const held = items.find((item) => item.profileUrl && item.position && item.companyName);
    const profileUrl = held?.profileUrl as string;
    const company = held?.companyName as string;
    const title = async () =>
      (await call(person, { profileUrl }, token)).data.person.position as string | null;
    await call(save, { profileUrl, company, position: 'Head of Kites' }, token);
    await upload();
    expect(await title()).toBe('Head of Kites');
    await call(save, { profileUrl, company, position: '' }, token);
    expect(await title()).toBeNull();
    await upload();
    expect(await title()).toBe(held?.position);
  });

  it('shows one candidate nothing of another’s', async () => {
    const asha = await connect(await createTestUser('asha'));
    const ravi = await connect(await createTestUser('ravi'));
    const mine = { profileUrl: PROFILE, name: 'Meera Sample', company: 'Kite Labs' };
    const { id } = (await call(save, mine, asha)).data.person as { id: number };
    expect((await call(person, { profileUrl: PROFILE }, ravi)).data.person).toBeNull();
    const theirs = await call(message, { personId: id, kind: 'advice', roleId: null }, ravi);
    expect(theirs.status).toBe(404);
  });

  it.each([
    'https://www.linkedin.com/feed/',
    'https://www.linkedin.com/company/kite',
    'https://linkedin.com.example.org/in/meera',
    'javascript:alert(1)',
  ])('refuses %s', async (profileUrl) => {
    const token = await connect(await createTestUser('asha'));
    expect((await call(person, { profileUrl }, token)).status).toBe(400);
    expect((await call(save, { profileUrl, name: 'M', company: 'K' }, token)).status).toBe(400);
  });

  it('answers nobody without a token, and gives no website permission to call it', async () => {
    for (const route of [person, save, message, revoke]) {
      expect((await call(route, { profileUrl: PROFILE })).status).toBe(401);
    }
    const folder = path.resolve(process.cwd(), 'src/app/api/panel');
    const files = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .map((name) => path.join(folder, name))
      .concat(path.resolve(process.cwd(), 'src/modules/panel/http.ts'))
      .filter((file) => statSync(file).isFile());
    expect(files).toHaveLength(6);
    for (const file of files) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/access-control|OPTIONS|cookies\(/i);
    }
  });

  it('writes no name, company or address to the logs, also when something breaks', async () => {
    const written: string[] = [];
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk: unknown) => {
        written.push(String(chunk));
        return true;
      });
    }
    const token = await connect(await createTestUser('asha'));
    await call(save, { profileUrl: PROFILE, name: 'Meera Sample', company: 'Kite Labs' }, token);
    await call(person, { profileUrl: PROFILE }, token);
    vi.spyOn(queries, 'loadToken').mockRejectedValueOnce(new Error('the database went away'));
    expect((await call(person, { profileUrl: PROFILE }, token)).status).toBe(500);
    vi.restoreAllMocks();
    expect(written.join('')).toContain('panel.person_failed');
    expect(written.join('')).not.toMatch(/Meera|Kite Labs|meera-sample/);
  });
});
