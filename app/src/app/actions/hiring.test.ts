import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { createApplicationForSentPitch, getApplication, getCompanyRole } from '@/modules/hiring';
import { overridePorts, resetPorts } from '@/ports/registry';
import type { Notice } from '@/ports/notify';
import {
  addHiringUser,
  addVerifiedHiringUser,
  codeIn,
  expectNoCandidatePay,
  loadUser,
  type VerifiedHiring,
} from '@/test/hiring';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { addCandidate, POSTING } from '@/test/pitch';

let signedIn: User | null = null;
vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => signedIn,
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
  requirePageUser: async () => signedIn,
  clientAddress: async () => null,
}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));
vi.mock('next/navigation', () => ({ redirect: () => undefined }));

const actions = await import('./hiring');
const candidateActions = await import('./applications');

const NOW = new Date('2026-12-26T06:00:00Z');
const EARLIER = new Date('2026-12-26T05:00:00Z');
let world: OutreachWorld;
let priya: VerifiedHiring;
let zed: VerifiedHiring;
let unverified: User;
let candidate: User;
let applicationId: number;
let roleId: number;
let notices: Notice[];

const ROLE = {
  title: 'Staff Product Manager, Ledger',
  workMode: 'onsite',
  location: 'Bengaluru',
  description: POSTING,
  skills: ['Payments'],
  experienceMinYears: 5,
  experienceMaxYears: 9,
  payMinInr: null,
  payMaxInr: null,
  applyMethod: 'kaam',
  applyLink: null,
};

const everything = async () =>
  JSON.stringify(
    await Promise.all(
      [
        'SELECT id, title, closed_at FROM roles ORDER BY id',
        'SELECT id, stage FROM applications ORDER BY id',
        'SELECT id FROM application_notes ORDER BY id',
        'SELECT id, seen_at FROM application_messages ORDER BY id',
        'SELECT id, company_id, is_work_email_verified FROM users ORDER BY id',
        'SELECT id FROM work_email_codes ORDER BY id',
        'SELECT user_id, job_title FROM hiring_profiles ORDER BY id',
      ].map(async (sql) => (await getPool().query(sql)).rows),
    ),
  );

/** Every action that needs a verified hiring user, called on Tidewater's records. */
const verifiedCalls = (): [string, () => Promise<{ ok: boolean; error?: string }>][] => [
  ['post a role', () => actions.postRoleAction(ROLE)],
  ['edit a role', () => actions.updateRoleAction(roleId, { ...ROLE, title: 'Changed title' })],
  ['close a role', () => actions.setRoleOpenAction(roleId, false)],
  ['move a stage', () => actions.moveStageAction(applicationId, 'shortlisted')],
  ['add a note', () => actions.addNoteAction(applicationId, 'A note')],
  ['send a message', () => actions.sendHiringMessageAction(applicationId, 'Hello')],
  ['mark a thread seen', () => actions.markHiringThreadSeenAction(applicationId)],
  ['leave the company', () => actions.leaveCompanyAction()],
  ['look for a person', () => actions.findInHiringAction('Asha')],
];

beforeEach(async () => {
  world = await setUpOutreachWorld();
  priya = await addVerifiedHiringUser('priya.h', 'priya.hiring@tidewater.example', {
    fullName: 'Priya Example',
    now: EARLIER,
  });
  zed = await addVerifiedHiringUser('zed.h', 'zed@harbourline.example', {
    companyName: 'Harbourline (fictional)',
    now: EARLIER,
  });
  unverified = await addHiringUser('new.h');
  candidate = await loadUser(world.asha);
  notices = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
  await sendPitch(world, NOW);
  applicationId = (await createApplicationForSentPitch(world.asha, world.pitchId, {
    now: NOW,
  })) as number;
  signedIn = priya.user;
  const posted = await actions.postRoleAction(ROLE);
  if (!posted.ok) throw new Error(posted.error);
  roleId = posted.roleId;
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('who may act for a company', () => {
  it.each(verifiedCalls().map(([name], index) => [name, index] as const))(
    'refuses to %s when signed out, a candidate, or not yet verified',
    async (_name, index) => {
      const before = await everything();
      for (const [who, message] of [
        [null, /sign in/i],
        [candidate, /access/i],
        [unverified, /work email/i],
      ] as const) {
        signedIn = who;
        const result = await (
          verifiedCalls()[index] as ReturnType<typeof verifiedCalls>[number]
        )[1]();
        expect(result).toMatchObject({ ok: false, error: expect.stringMatching(message) });
      }
      expect(await everything()).toBe(before);
      expect(notices).toEqual([]);
    },
  );

  it('a verified user of another company cannot touch this company’s role or application', async () => {
    const before = await everything();
    signedIn = zed.user;
    for (const [name, call] of verifiedCalls().slice(1, 7)) {
      expect(await call(), name).toMatchObject({
        ok: false,
        error: expect.stringMatching(/not found/),
      });
    }
    expect(await everything()).toBe(before);
    expect(notices).toEqual([]);
  });

  it('a malformed id gets the same answer as someone else’s', async () => {
    for (const id of ['1; DROP TABLE roles', -4, 1.5, null, 9_999_999_999]) {
      expect(await actions.moveStageAction(id, 'shortlisted')).toMatchObject({
        ok: false,
        error: expect.stringMatching(/not found/),
      });
      expect(await actions.setRoleOpenAction(id, false)).toMatchObject({ ok: false });
    }
  });
});

describe('a verified hiring user', () => {
  it('posts, edits, closes and reopens their company’s role', async () => {
    expect(
      await actions.updateRoleAction(roleId, { ...ROLE, title: 'Principal PM, Ledger' }),
    ).toEqual({ ok: true });
    expect((await getCompanyRole(priya.actor, roleId))?.title).toBe('Principal PM, Ledger');
    expect(await actions.setRoleOpenAction(roleId, false)).toEqual({ ok: true });
    expect((await getCompanyRole(priya.actor, roleId))?.isOpen).toBe(false);
    expect(await actions.setRoleOpenAction(roleId, true)).toEqual({ ok: true });
    expect(await actions.postRoleAction({ ...ROLE, title: '' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/title/),
    });
    expect(await actions.postRoleAction('nonsense')).toMatchObject({ ok: false });
  });

  it('moves, notes and messages; nothing that comes back carries the candidate’s pay', async () => {
    const results = [
      await actions.moveStageAction(applicationId, 'interview'),
      await actions.addNoteAction(applicationId, 'Good on pricing.'),
      await actions.sendHiringMessageAction(applicationId, 'Could you talk on Tuesday?'),
      await actions.markHiringThreadSeenAction(applicationId),
    ];
    expect(results).toEqual([
      { ok: true, move: { from: 'new', isUndoable: true } },
      { ok: true },
      { ok: true },
      { ok: true },
    ]);
    const detail = await getApplication(priya.actor, applicationId);
    expect(detail).toMatchObject({ stage: 'interview' });
    expect(detail?.notes).toHaveLength(1);
    expect(detail?.messages).toHaveLength(1);
    expectNoCandidatePay([results, detail]);
    expect(await actions.moveStageAction(applicationId, 'nonsense')).toMatchObject({ ok: false });
    expect(await actions.addNoteAction(applicationId, { body: 'x' })).toMatchObject({ ok: false });
  });

  it('finds its own applicants first and then its roles, and refuses what is not words', async () => {
    const result = await actions.findInHiringAction('asha');
    expect(result).toMatchObject({
      ok: true,
      found: [{ href: `/hiring/applications/${applicationId}`, label: 'Asha Sample' }],
    });
    expectNoCandidatePay(result);
    expect(await actions.findInHiringAction('ledger')).toMatchObject({
      ok: true,
      found: [{ href: `/hiring/roles/${roleId}`, hint: 'Role' }],
    });
    for (const nonsense of [null, { a: 1 }, 'x'.repeat(101)]) {
      expect(await actions.findInHiringAction(nonsense)).toMatchObject({ ok: false });
    }
    signedIn = zed.user;
    expect(await actions.findInHiringAction('asha')).toEqual({ ok: true, found: [] });
    expect(await actions.findInHiringAction('ledger')).toEqual({ ok: true, found: [] });
  });

  it('leaves the company and can no longer act', async () => {
    expect(await actions.leaveCompanyAction()).toEqual({ ok: true });
    signedIn = await loadUser(priya.user.id);
    expect(await actions.moveStageAction(applicationId, 'offer')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/work email/i),
    });
  });
});

describe('the work-email check', () => {
  it('is only for hiring accounts', async () => {
    const input = { fullName: 'A Person', jobTitle: 'Recruiter', email: 'a@tidewater.example' };
    for (const who of [null, candidate]) {
      signedIn = who;
      expect(await actions.requestWorkEmailCodeAction(input)).toMatchObject({ ok: false });
      expect(await actions.confirmWorkEmailCodeAction('123456')).toMatchObject({ ok: false });
      expect(
        await actions.saveHiringProfileAction({ fullName: 'A Person', jobTitle: 'Recruiter' }),
      ).toMatchObject({ ok: false });
    }
    expect(notices).toEqual([]);
  });

  it('sends a code, refuses a personal address, and verifies with the right code', async () => {
    signedIn = unverified;
    expect(
      await actions.requestWorkEmailCodeAction({
        fullName: 'Nila Example',
        jobTitle: 'Recruiter',
        email: 'nila@gmail.com',
      }),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/work/i) });
    expect(
      await actions.requestWorkEmailCodeAction({
        fullName: 'Nila Example',
        jobTitle: 'Recruiter',
        email: 'nila@tidewater.example',
      }),
    ).toEqual({ ok: true, status: 'sent', email: 'nila@tidewater.example' });
    expect(await actions.confirmWorkEmailCodeAction('000000')).toMatchObject({ ok: false });
    const good = await actions.confirmWorkEmailCodeAction(codeIn(notices.at(-1)));
    expect(good).toMatchObject({ ok: true, companyName: 'Tidewater Pay (fictional)' });
    expect(await loadUser(unverified.id)).toMatchObject({
      isWorkEmailVerified: true,
      companyId: world.companyId,
    });
  });

  it('cannot be confirmed by someone other than the person who asked', async () => {
    signedIn = unverified;
    await actions.requestWorkEmailCodeAction({
      fullName: 'Nila Example',
      jobTitle: 'Recruiter',
      email: 'nila@tidewater.example',
    });
    const code = codeIn(notices.at(-1));
    signedIn = await addHiringUser('other.h');
    expect(await actions.confirmWorkEmailCodeAction(code)).toMatchObject({ ok: false });
    expect((await loadUser(signedIn.id)).isWorkEmailVerified).toBe(false);
  });
});

describe('the candidate’s side', () => {
  it('replies in their own thread only, and never as a hiring user', async () => {
    await actions.sendHiringMessageAction(applicationId, 'Could you talk on Tuesday?');
    const other = await loadUser(await addCandidate('other'));
    for (const who of [null, priya.user, other]) {
      signedIn = who;
      expect(
        await candidateActions.sendApplicationMessageAction(applicationId, 'Yes'),
      ).toMatchObject({ ok: false });
      expect(await candidateActions.markApplicationThreadSeenAction(applicationId)).toMatchObject({
        ok: false,
      });
      expect(
        await candidateActions.applyThroughRolishAction(world.pitchId, 'f'.repeat(64)),
      ).toMatchObject({ ok: false });
    }
    signedIn = candidate;
    expect(await candidateActions.markApplicationThreadSeenAction(applicationId)).toEqual({
      ok: true,
    });
    expect(await candidateActions.sendApplicationMessageAction(applicationId, 'Yes')).toEqual({
      ok: true,
    });
    expect((await getApplication(priya.actor, applicationId))?.messages).toHaveLength(2);
    expect(
      await candidateActions.applyThroughRolishAction(world.pitchId, 'not-a-fingerprint'),
    ).toMatchObject({ ok: false });
  });
});
