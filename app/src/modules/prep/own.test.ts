import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { createTestUser } from '@/test/users';
import { getOwnPrepBrief } from './index';

let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld();
});
afterAll(() => resetPorts());

describe('interview preparation by the candidate’s own AI', () => {
  it('gives the job and the profile without a name, an address or pay, and costs and keeps nothing', async () => {
    const text = await getOwnPrepBrief(world.asha, {
      companyName: 'Tidewater Pay (fictional)',
      roleTitle: 'Senior Product Manager',
      jobText: 'Own the checkout. Write to priya@tidewater.example.',
      aboutInterview: 'A call of 30 minutes.',
    });
    expect(text).toContain('Cut checkout drop-off from 31% to 22%');
    expect(text).toContain('Own the checkout.');
    expect(text).toContain('A call of 30 minutes.');
    expect(text).not.toMatch(/priya@|Asha Sample|4200000|42,00,000/);
    expect(world.llm.requests).toHaveLength(0);
    const { rowCount } = await getPool().query('SELECT 1 FROM interview_preps');
    expect(rowCount).toBe(0);
    expect((await getPool().query('SELECT 1 FROM jobs')).rowCount).toBe(0);
  });

  it('asks for a confirmed profile first', async () => {
    const { id } = { id: await createTestUser('noprofile') };
    await expect(
      getOwnPrepBrief(id, { companyName: 'Lantern Labs (fictional)', roleTitle: 'PM' }),
    ).rejects.toThrow(/Confirm your profile/);
  });
});
