import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { resetDatabase } from '@/test/db';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import * as notetaker from './index';
import { recordAndFinish } from './testing';

/**
 * BINDING RULE: nothing about a candidate's interviews is visible to a hiring account, not
 * even that a recording exists. Every function that takes a user checks the stored kind of
 * account, and nothing on the other side imports this module or names its tables.
 */

const SRC = path.resolve(process.cwd(), 'src');
function sourceFiles(target: string): string[] {
  if (statSync(target).isDirectory()) {
    return readdirSync(target).flatMap((name) => sourceFiles(path.join(target, name)));
  }
  return /\.(ts|tsx)$/.test(target) && !/\.test\.tsx?$/.test(target) ? [target] : [];
}
const relative = (file: string) => path.relative(SRC, file).split(path.sep).join('/');
const text = (file: string) => readFileSync(file, 'utf8');

/**
 * Takes a user but asks for no session: for account deletion and for an account that is taken
 * back. Neither is a notetaker screen, and neither gives anything of a recording back.
 */
const SYSTEM = ['deleteAllForUser', 'endAllBrowsers'];
/** Reads configuration only, or formats a number. */
const PURE = ['isNotetakerOn', 'isRecorderOut', 'recorderStoreUrl', 'formatClock'];

beforeEach(async () => {
  await resetDatabase();
  useTestPorts();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

it('refuses a hiring account in every function that takes a user', async () => {
  const asha = await createTestUser('asha');
  const id = await recordAndFinish(asha);
  const h = await createTestUser('priya', 'hiring');
  const calls: Record<string, () => Promise<unknown>> = {
    addMark: () =>
      notetaker.addMark(h, id, { clientMarkId: crypto.randomUUID(), atMs: null, text: 'A note.' }),
    correctWords: () => notetaker.correctWords(h, id, [{ id: 1, text: 'Words.' }]),
    deleteMark: () => notetaker.deleteMark(h, id, 1),
    linkNotes: () => notetaker.linkNotes(h, id, null),
    listAskedQuestions: () => notetaker.listAskedQuestions(h),
    listInterviewChoices: () => notetaker.listInterviewChoices(h),
    nameOthers: () => notetaker.nameOthers(h, id, 'Ravi'),
    nameSpeaker: () => notetaker.nameSpeaker(h, id, [1], { side: 'you', name: null }),
    searchNotes: () => notetaker.searchNotes(h, 'team'),
    checkEmployer: () => notetaker.checkEmployer(h, 'int_100'),
    createPairingCode: () => notetaker.createPairingCode(h),
    deleteNotes: () => notetaker.deleteNotes(h, id),
    draftThankYou: () => notetaker.draftThankYou(h, id, 'Thank you.'),
    getNotes: () => notetaker.getNotes(h, id),
    listBrowsers: () => notetaker.listBrowsers(h),
    listInterviews: () => notetaker.listInterviews(h),
    listNotes: () => notetaker.listNotes(h),
    hasNotesPlace: () => notetaker.hasNotesPlace(h),
    removeBrowser: () => notetaker.removeBrowser(h, 100),
    retrySummary: () => notetaker.retrySummary(h, id),
  };
  const exported = Object.entries(notetaker)
    .filter(([name, value]) => typeof value === 'function' && ![...SYSTEM, ...PURE].includes(name))
    .map(([name]) => name);
  expect(Object.keys(calls).sort()).toEqual(exported.sort());
  for (const [name, call] of Object.entries(calls)) {
    await expect(call(), name).rejects.toMatchObject({ code: 'forbidden' });
  }
});

describe('who can reach the module', () => {
  const outside = sourceFiles(SRC).filter(
    (file) => !relative(file).startsWith('modules/notetaker/'),
  );

  it('is imported only by candidate screens, their actions, its own API and the worker', () => {
    const allowed = [
      'app/(candidate)/',
      'app/(candidate-records)/',
      'app/actions/notetaker.ts',
      'app/api/notetaker/v1/',
      'app/api/notetaker/page/',
      // Whether to show the way in. Candidate accounts only: see openings.test.ts.
      'modules/openings/',
      // Whether to lead to the recorder when an interview is about to begin.
      'modules/next-steps/',
      // An account taken back: it ends the browsers' tokens and reads nothing. See below.
      'app/(public)/not-me/put-back.ts',
      'test/notetaker.ts',
      'worker/handlers.ts',
      'worker/main.ts',
    ];
    const strangers = outside
      .filter((file) => /modules\/notetaker/.test(text(file)))
      .map(relative)
      .filter((name) => !allowed.some((prefix) => name.startsWith(prefix)));
    expect(strangers).toEqual([]);
  });

  it('gives the way back into an account the end of its browsers, and nothing else', () => {
    const file = outside.find((name) => relative(name) === 'app/(public)/not-me/put-back.ts')!;
    const imports = text(file).match(/import .*modules\/notetaker.*/g);
    expect(imports).toEqual(["import { endAllBrowsers } from '@/modules/notetaker';"]);
  });

  it('has tables that nothing else names, apart from the test set-up', () => {
    const named = outside
      .filter((file) =>
        /\bnotetaker_(sessions|chunks|segments|points|tokens|usage|pairing|marks)/.test(text(file)),
      )
      .map(relative);
    expect(named).toEqual(['test/tables.ts']);
  });

  it('keeps functions that ask for no session away from everything a user can reach', () => {
    const screens = sourceFiles(path.join(SRC, 'app')).concat(
      sourceFiles(path.join(SRC, 'modules/notetaker/components')),
    );
    const calls = new RegExp(`\\b(${SYSTEM.join('|')})\\b`);
    expect(screens.filter((file) => calls.test(text(file))).map(relative)).toEqual([
      'app/(public)/not-me/put-back.ts',
    ]);
  });
});
