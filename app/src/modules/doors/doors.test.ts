import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import '@/worker/handlers';
import { eraseSteps } from '@/modules/account-deletion/steps';
import { resetPorts } from '@/ports/registry';
import { addCandidate, draftedPitch, S, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { makeDoor, saidIn, type Basis, type Said } from './build';
import { getDoors, getLetterFile, saveDoor, shortenDoors } from './index';
import { cleanShort } from './shorten';
import { FORM_LIMIT, LENGTH, SHORTEN_PER_DAY, type DoorsView } from './types';

const said = (text: string, about: Said['about'], paragraph = 1): Said => ({
  text,
  about,
  paragraph,
});
const basis: Basis = {
  name: 'Asha Rao',
  roleTitle: 'Store Manager',
  companyName: 'Harbour Money',
  isDirect: false,
  toFirstName: 'Meera',
  said: [
    said('I run a store of 14 people.', 'me'),
    said('At Lotus Foods I cut billing time from 12 minutes to 5.', 'me'),
    said('You are opening 9 stores in Pune.', 'them', 2),
    said('Could we speak for 20 minutes?', 'plain', 3),
  ],
  project: null,
  noticePeriodDays: 0,
  links: [],
};

describe('shapes made by rule', () => {
  it('keeps each inside its place, whatever the length of the job or the facts', () => {
    const long: Basis = {
      ...basis,
      roleTitle: 'Senior Manager '.repeat(20).trim(),
      said: Array.from({ length: 12 }, (_, index) =>
        said(`I did a long and careful thing number ${index} ${'and more '.repeat(20)}.`, 'me'),
      ),
    };
    for (const each of [basis, long]) {
      expect(makeDoor(each, 'note').length).toBeLessThanOrEqual(300);
    }
    expect(makeDoor(basis, 'note')).toBe(
      'Hi Meera, I am applying for the Store Manager role at Harbour Money. I run a store of 14 people. Could we connect?',
    );
  });

  it('answers a form only with what is known', () => {
    expect(makeDoor(basis, 'form:why_us')).toBe('You are opening 9 stores in Pune.');
    expect(makeDoor(basis, 'form:notice')).toBe('I can start right away.');
    expect(makeDoor({ ...basis, noticePeriodDays: null }, 'form:notice')).toBe('');
    expect(makeDoor(basis, 'form:pay')).toBe('');
    expect(makeDoor(basis, 'form:project')).toBe('');
  });

  it('leaves out greetings, the name, and every sentence that is not backed', () => {
    const unit = (text: string, state: string, claimNumbers: number[] = []) => ({
      text,
      state,
      claimNumbers,
    });
    const found = saidIn(
      {
        documents: {
          email: {
            blocks: [
              [unit('Hi Meera,', 'plain')],
              [unit('I led 14 people.', 'supported', [1]), unit('I won a prize.', 'flagged', [2])],
              [unit('You grew by half.', 'not_checked')],
              [unit('Kind regards,', 'plain'), unit('Asha Rao', 'plain')],
            ],
          },
        },
        claims: [{ number: 1, sourceKind: 'profile' }],
      } as never,
      'Asha Rao',
    );
    expect(found).toEqual({ said: [said('I led 14 people.', 'me')], leftOut: 2 });
  });

  it('drops a shorter text with a figure, a name or a claim that was never there', () => {
    const one = (text: string, from = [2]) => [{ text, from }];
    const kept = (note: string, from?: number[]) =>
      cleanShort({ note: one(note, from), message: [], whatsapp: [] }, basis, makeDoor).length;
    expect(kept('I cut billing time from 12 minutes to 5.')).toBe(1);
    expect(kept('I cut billing time from 12 minutes to 3.')).toBe(0);
    expect(kept('I cut billing time at Tata from 12 minutes to 5.')).toBe(0);
    expect(kept('I led the best retail turnaround in the country.')).toBe(0);
    expect(kept('I cut billing time from 12 minutes to 5.', [9])).toBe(0);
  });
});

describe('doors of a pitch', () => {
  let world: PitchWorld;
  let pitchId: number;
  const read = async () => (await getDoors(world.asha, pitchId)) as DoorsView;

  beforeEach(async () => {
    world = await setUpPitchWorld();
    pitchId = await draftedPitch(world);
  });
  afterEach(() => resetPorts());
  afterAll(() => closeDb());

  it('says the checked words, keeps changes, and gives them back', async () => {
    const view = await read();
    expect(view.texts.note.made).toContain(S.result);
    expect(view.texts.letter.made).toContain(S.role);
    expect(view.texts.letter.made).not.toContain(S.ask);
    expect(view.texts['form:why_us'].made).toContain(S.role);
    expect(view.isSent).toBe(false);

    await saveDoor(world.asha, pitchId, 'note', 'Hello, my own words.');
    expect((await read()).texts.note.own).toBe('Hello, my own words.');
    await saveDoor(world.asha, pitchId, 'note', view.texts.note.made);
    expect((await read()).texts.note.own).toBeNull();
    await expect(
      saveDoor(world.asha, pitchId, 'note', 'a'.repeat(LENGTH.note.limit + 1)),
    ).rejects.toThrow();
    await expect(
      saveDoor(world.asha, pitchId, 'form:pay', 'a'.repeat(FORM_LIMIT + 1)),
    ).rejects.toThrow();
    await expect(saveDoor(world.asha, pitchId, 'fax', 'Hello')).rejects.toThrow(/not found/);
  });

  it('keeps only the shorter texts that hold, and counts the tries of a day', async () => {
    const at = (await read()).texts;
    const numbers = [1, 2, 3, 4, 5];
    world.llm.script({
      note: [{ text: 'I cut checkout drop-off from 31% to 22%.', from: numbers }],
      message: [{ text: 'I cut checkout drop-off from 31% to 12%.', from: numbers }],
      whatsapp: [],
    });
    expect(await shortenDoors(world.asha, pitchId)).toEqual({ changed: ['note'] });
    const { texts, shortensLeft } = await read();
    expect(texts.note.own).toContain('I cut checkout drop-off from 31% to 22%.');
    expect(texts.message).toEqual(at.message);
    expect(shortensLeft).toBe(SHORTEN_PER_DAY - 1);
    await getPool().query(
      'INSERT INTO pitch_door_runs (user_id) SELECT $1 FROM generate_series(1, $2)',
      [world.asha, SHORTEN_PER_DAY],
    );
    await expect(shortenDoors(world.asha, pitchId)).rejects.toThrow(/times a day/);
  });

  it('makes the letter as a PDF and a Word file', async () => {
    const pdf = await getLetterFile(world.asha, pitchId, 'pdf');
    expect(pdf?.name).toBe('Asha Sample - Cover letter.pdf');
    expect(
      Buffer.from(pdf?.bytes ?? [])
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    const word = await getLetterFile(world.asha, pitchId, 'docx');
    expect(
      Buffer.from(word?.bytes ?? [])
        .subarray(0, 2)
        .toString(),
    ).toBe('PK');
  });

  it('is nobody else’s, and goes with the account', async () => {
    const other = await addCandidate('other');
    expect(await getDoors(other, pitchId)).toBeNull();
    expect(await getLetterFile(other, pitchId, 'pdf')).toBeNull();
    await expect(saveDoor(other, pitchId, 'note', 'Hello')).rejects.toThrow(/not found/);
    await expect(shortenDoors(other, pitchId)).rejects.toThrow(/not found/);
    await saveDoor(world.asha, pitchId, 'whatsapp', 'My own.');
    const step = eraseSteps().find(([name]) => name === 'doors')?.[1];
    await step?.({
      userId: world.asha,
      kind: 'candidate',
      email: null,
      closedAt: new Date(),
      now: new Date(),
    });
    expect((await getPool().query('SELECT 1 FROM pitch_doors')).rowCount).toBe(0);
  });
});
