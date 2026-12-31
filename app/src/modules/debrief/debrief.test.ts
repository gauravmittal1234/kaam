import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { addOutsideInterview } from '@/modules/interviews';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts, overridePorts, resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import {
  deleteDebrief,
  draftThanks,
  getDebrief,
  listDebriefs,
  listDuePromises,
  listUnwritten,
  markPromise,
  remindOfPromises,
  saveDebrief,
} from './index';
import { thankYouFrom } from './thank-you';

/** Ten in the morning in India, and the night before it. */
const NOW = new Date('2026-12-30T04:30:00Z');
const NIGHT = new Date('2026-12-29T20:30:00Z');
const TODAY = '2026-12-30';
let asha: number;
let ravi: number;
let mails: string[];

const note = (extra: object = {}) => ({
  companyName: 'Harbour Money',
  roleTitle: 'Product Lead',
  heldOn: '2026-12-29',
  questions: [
    { text: 'Why this role?', went: 'well' },
    { text: '  ', went: 'fine' },
  ],
  promises: [
    { isMine: true, what: 'Send the sheet', dueOn: TODAY },
    { isMine: false, what: 'They call', dueOn: '2027-01-04' },
    { isMine: true, what: ' ' },
  ],
  ...extra,
});
const save = (extra?: object, id: number | null = null) =>
  saveDebrief(asha, id, note(extra), { now: NOW });

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  mails = [];
  overridePorts({
    notify: {
      ...getPorts().notify,
      send: async ({ subject, body }: { subject?: string; body: string }) => {
        mails.push(`${subject}\n${body}`);
      },
    } as never,
  });
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('notes of an interview', () => {
  it('keeps what was written, without the empty lines, and can be changed', async () => {
    const { id } = await save();
    const first = await getDebrief(asha, id);
    expect(first?.questions).toEqual([{ text: 'Why this role?', went: 'well' }]);
    expect(first?.promises.map((each) => each.what)).toEqual(['Send the sheet', 'They call']);
    await save({ learned: 'Small team.', promises: [first?.promises[0]] }, id);
    const second = await getDebrief(asha, id);
    expect(second?.learned).toBe('Small team.');
    expect(second?.promises).toHaveLength(1);
    expect(await listDebriefs(asha)).toHaveLength(1);
    await expect(save({ heldOn: '2026-12-31' })).rejects.toThrow(/still to come/);
    await expect(save({ companyName: ' ' })).rejects.toThrow(/company/);
  });

  it('can be about an interview on the calendar, said at once or later, and once only', async () => {
    const add = async (userId: number, startsAt: string, companyName: string) =>
      (
        await addOutsideInterview(
          userId,
          {
            companyName,
            roleTitle: 'Product Lead',
            startsAt,
            durationMinutes: 45,
            format: 'phone',
            place: '',
            attendees: '',
            note: '',
          },
          { now: new Date('2026-12-20T10:00:00+05:30') },
        )
      ).interviewId;
    const held = await add(asha, '2026-12-28T11:00', 'Harbour Money');
    const other = await add(asha, '2026-12-29T09:00', 'Cobalt Pay');
    await add(asha, '2027-01-20T11:00', 'Still to come');
    const theirs = await add(ravi, '2026-12-28T15:00', 'Harbour Money');
    const names = async () =>
      (await listUnwritten(asha, { now: NOW })).map((each) => [each.id, each.heldOn]);
    expect(await names()).toEqual([
      [other, '2026-12-29'],
      [held, '2026-12-28'],
    ]);

    // Written first, and told afterwards which one it was.
    const { id } = await save();
    await save({ interviewId: held }, id);
    expect((await getDebrief(asha, id))?.interviewId).toBe(held);
    expect(await names()).toEqual([[other, '2026-12-29']]);
    // It stays what it was about, and one interview has one set of notes.
    await save({ interviewId: other }, id);
    expect((await getDebrief(asha, id))?.interviewId).toBe(held);
    await expect(save({ interviewId: held })).rejects.toThrow(/already have notes/);
    await expect(save({ interviewId: theirs })).rejects.toThrow(/not found/);
  });

  it('is only ever its writer’s', async () => {
    const { id } = await save();
    const promise = (await getDebrief(asha, id))?.promises[0]?.id as number;
    expect(await getDebrief(ravi, id)).toBeNull();
    await expect(saveDebrief(ravi, id, note(), { now: NOW })).rejects.toThrow(/not found/);
    await expect(markPromise(ravi, promise, true)).rejects.toThrow(/not found/);
    await expect(deleteDebrief(ravi, id)).rejects.toThrow(/not found/);
    await expect(draftThanks(ravi, id, 'Thank you.')).rejects.toThrow(/not found/);
    await expect(save({ interviewId: 999 })).rejects.toThrow(/not found/);
  });

  it('brings a promise up on its day, once by email and by day, and not once it is kept', async () => {
    const { id } = await save();
    expect(await remindOfPromises({ now: NIGHT })).toBe(0);
    expect(await remindOfPromises({ now: NOW })).toBe(1);
    expect(await remindOfPromises({ now: NOW })).toBe(0);
    // Whoever sees the screen of a phone learns nothing from it.
    expect(mails[0]).not.toMatch(/Harbour|sheet/);
    const [due] = await listDuePromises(asha, { now: NOW });
    expect(due?.what).toBe('Send the sheet');
    await markPromise(asha, due?.id as number, true, { now: NOW });
    expect(await listDuePromises(asha, { now: NOW })).toEqual([]);
    expect(await getDebrief(asha, id)).not.toBeNull();
  });

  it('tries an email again when it surely did not go, and not when it may have', async () => {
    await save();
    const failing = (error: Error) =>
      overridePorts({ notify: { send: () => Promise.reject(error) } as never });
    failing(new Error('down'));
    expect(await remindOfPromises({ now: NOW })).toBe(0);
    failing(new NoticeInDoubt('maybe'));
    expect(await remindOfPromises({ now: NOW })).toBe(0);
    overridePorts({ notify: { send: async () => void mails.push('sent') } as never });
    expect(await remindOfPromises({ now: NOW })).toBe(0);
    expect(mails).toEqual([]);
  });

  it('goes with the account', async () => {
    await save();
    const step = eraseSteps().find(([name]) => name === 'debrief')?.[1];
    await step?.({ userId: asha, kind: 'candidate', email: null, closedAt: NOW, now: NOW });
    expect((await getPool().query('SELECT 1 FROM debriefs')).rowCount).toBe(0);
    expect((await getPool().query('SELECT 1 FROM debrief_promises')).rowCount).toBe(0);
  });
});

describe('the thank-you', () => {
  it('says only what they wrote, and greets one person by name', () => {
    const base = { roleTitle: 'Product Lead', liked: 'the new app.', from: 'Asha Rao' };
    const one = thankYouFrom({ ...base, met: 'Meera Nair', promises: ['send the sheet'] });
    expect(one).toContain('Meera');
    expect(one).toContain('hearing about the new app.');
    expect(one).toContain('send the sheet.');
    const two = thankYouFrom({ ...base, met: 'Meera and Dev', promises: [] });
    expect(two).not.toContain('Meera');
    expect(two).not.toContain('promised');
  });
});
