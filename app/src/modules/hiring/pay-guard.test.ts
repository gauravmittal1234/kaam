import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getOwnPay } from '@/modules/profile/private-pay';
import { overridePorts, resetPorts } from '@/ports/registry';
import { addVerifiedHiringUser, expectNoCandidatePay, type VerifiedHiring } from '@/test/hiring';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import {
  addNote,
  getApplication,
  listRoleApplications,
  moveStage,
  sendHiringMessage,
} from './applications';
import { getHiringHome, listApplicants, listConversations } from './inbox';
import { createApplicationForSentPitch } from './intake';
import { getCompanyRole, listCompanyRoles } from './roles';
import { getHiringAccount, listTeam } from './verify';

/**
 * The hiring side never sees a candidate's minimum or current pay. This extends the
 * guard in profile/preferences.test.ts (which already refuses any mention of the pay
 * figures outside the profile module, the candidate's own screens and matching) with
 * two more checks: hiring-side code cannot reach the functions that could read them,
 * and nothing a hiring user is given contains them.
 */

const SRC = path.resolve(process.cwd(), 'src');
const HIRING_SIDE = [
  'modules/hiring',
  'app/(hiring)',
  'app/(hiring-records)',
  'app/api/hiring',
  'app/actions/hiring.ts',
  'app/actions/as-hiring.ts',
];

function hiringSideFiles(): string[] {
  const files: string[] = [];
  const walk = (target: string) => {
    let stat;
    try {
      stat = statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) for (const name of readdirSync(target)) walk(path.join(target, name));
    else if (/\.(ts|tsx)$/.test(target) && !/\.test\.tsx?$/.test(target)) files.push(target);
  };
  for (const entry of HIRING_SIDE) walk(path.join(SRC, entry));
  return files;
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');

describe('hiring-side code cannot reach a candidate’s pay', () => {
  const files = hiringSideFiles();

  it('covers the module, the screens and the actions', () => {
    const names = files.map(relative);
    expect(names).toContain('modules/hiring/application-queries.ts');
    expect(names).toContain('app/actions/hiring.ts');
    expect(names.some((name) => name.startsWith('app/(hiring)/'))).toBe(true);
    expect(names.some((name) => name.startsWith('app/(hiring-records)/'))).toBe(true);
  });

  it('never names pay, preferences, matches, groups or the tracker', () => {
    const banned =
      /getOwnPay|private-pay|candidate_private_pay|candidatePrivatePay|minimumPay|currentPay|minimum_pay|current_pay|PayInr|getPreferences|savePreferences|candidatePreferences|candidate_preferences|compareWithOwnMinimum|@\/modules\/(matching|groups|outreach|negotiation|pay|market)|getMatchForRole|getTrackerPitch/;
    const offenders = files.filter((file) => banned.test(readFileSync(file, 'utf8'))).map(relative);
    expect(offenders).toEqual([]);
  });

  it('takes from the profile and pitch modules only what a candidate sent', () => {
    const allowed: Record<string, string[]> = {
      '@/modules/profile': ['readVoiceIntro'],
      '@/modules/pitch': ['getPitchDocuments', 'PitchDocuments'],
    };
    const taken: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      // No reaching past a module's front door.
      expect(text, relative(file)).not.toMatch(/@\/modules\/(profile|pitch)\//);
      for (const match of text.matchAll(
        /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(@\/modules\/(?:profile|pitch))'/g,
      )) {
        const names = (match[1] ?? '')
          .split(',')
          .map((name) => name.replace(/^\s*type\s+/, '').trim())
          .filter(Boolean);
        for (const name of names) {
          if (!(allowed[match[2] as string] ?? []).includes(name)) {
            taken.push(`${relative(file)}: ${name}`);
          }
        }
      }
    }
    expect(taken).toEqual([]);
  });

  it('selects no column of the tables that describe a candidate', () => {
    const queryFiles = files.filter((file) => /queries\.ts$/.test(file));
    expect(queryFiles.length).toBeGreaterThanOrEqual(3);
    for (const file of queryFiles) {
      expect(readFileSync(file, 'utf8'), relative(file)).not.toMatch(
        /candidateProfiles|candidate_profiles|candidateSkills|roleMatches|role_matches|pitchOutreach|pitch_outreach|outreachMessages|groupMembers|group_/,
      );
    }
  });
});

describe('nothing a hiring user is given contains a candidate’s pay', () => {
  const NOW = new Date('2026-12-26T06:00:00Z');
  let world: OutreachWorld;
  let priya: VerifiedHiring;

  beforeEach(async () => {
    world = await setUpOutreachWorld();
    priya = await addVerifiedHiringUser('priya.h', 'priya.hiring@tidewater.example', {
      now: new Date('2026-12-26T05:00:00Z'),
    });
    overridePorts({ notify: { send: async () => undefined } });
  });
  afterEach(() => resetPorts());
  afterAll(() => closeDb());

  it('in any read, after every kind of change, or in the rows kept for the company', async () => {
    // The candidate does have private figures on file.
    expect(await getOwnPay(world.asha)).toEqual({
      minimumPayInr: 4_200_000,
      currentPayInr: 3_600_000,
    });
    await sendPitch(world, NOW);
    const id = (await createApplicationForSentPitch(world.asha, world.pitchId)) as number;
    await moveStage(priya.actor, id, 'interview');
    await addNote(priya.actor, id, 'A note');
    await sendHiringMessage(priya.actor, id, 'Hello');

    const given = [
      await getHiringAccount(priya.user),
      await listTeam(priya.actor),
      await listCompanyRoles(priya.actor),
      await getCompanyRole(priya.actor, world.roleId),
      await listRoleApplications(priya.actor, world.roleId),
      await getApplication(priya.actor, id),
      await getHiringHome(priya.actor),
      await listApplicants(priya.actor),
      await listConversations(priya.actor),
    ];
    expectNoCandidatePay(given);

    const stored = [];
    for (const table of [
      'applications',
      'application_events',
      'application_notes',
      'application_messages',
      'posted_roles',
      'hiring_profiles',
    ]) {
      stored.push((await getPool().query(`SELECT * FROM ${table}`)).rows);
    }
    expectNoCandidatePay(stored);
  });

  it('and the check itself notices a pay figure or a pay field', () => {
    expect(() => expectNoCandidatePay({ note: 'asks for 4200000' })).toThrow(/private pay/);
    expect(() => expectNoCandidatePay({ minimumPayInr: 1 })).toThrow(/pay field/);
    expect(() => expectNoCandidatePay([{ current_pay: null }])).toThrow(/pay field/);
    expect(() => expectNoCandidatePay({ expectedSalary: 1 })).toThrow(/pay field/);
  });
});
