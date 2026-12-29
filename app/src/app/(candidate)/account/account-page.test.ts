import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { FARAH, PRIYA, sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { resetPorts } from '@/ports/registry';
import { makeCopy } from './download/copy';
import { loadHolds } from './holds';

let world: OutreachWorld;
const person = async (id: number) => {
  const { rows } = await getPool().query<{ email: string; created_at: Date }>(
    'SELECT email, created_at FROM users WHERE id = $1',
    [id],
  );
  const row = rows[0]!;
  return { id, email: row.email, displayName: 'Asha', createdAt: row.created_at };
};

beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a copy of your own data', () => {
  it('has the person’s own words and pay, and nobody else’s address', async () => {
    await sendPitch(world);
    const copy = await makeCopy(await person(world.asha));
    expect(copy.payOnlyYouSee).toEqual({ minimumPayInr: 4_200_000, currentPayInr: 3_600_000 });
    expect(copy.profile?.experience.length).toBeGreaterThan(0);
    expect(copy.pitches).toHaveLength(1);
    expect(copy.pitches[0]?.email?.body).toBeTruthy();
    const file = JSON.stringify(copy);
    for (const address of [PRIYA, FARAH]) expect(file).not.toContain(address);
    // The keys our tables are joined by are nobody's business.
    expect(file).not.toMatch(/"(userId|id|companyId|roleId|resumeFileId)":/);
  });

  it('of another person has none of it', async () => {
    const { rows } = await getPool().query<{ id: number }>(
      `INSERT INTO users (email, kind) VALUES ('ben@candidates.example', 'candidate') RETURNING id`,
    );
    const copy = await makeCopy(await person(rows[0]!.id));
    expect(copy).toMatchObject({ profile: null, preferences: null, pitches: [], interviews: [] });
  });
});

describe('what Rolish holds', () => {
  it('counts what is there and says who can read it', async () => {
    const before = await loadHolds(world.asha);
    const row = (held: typeof before, title: string) => held.find((one) => one.title === title);
    expect(row(before, 'Pitches')).toMatchObject({ count: '1 draft', reads: 'sent' });
    expect(row(before, 'What you want, and your pay')).toMatchObject({ reads: 'you' });
    expect(row(before, 'Interview notes')?.count).toBeNull();
    await sendPitch(world);
    expect(row(await loadHolds(world.asha), 'Pitches')?.count).toBe('1 sent');
  });
});
