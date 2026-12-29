import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { readInput, typedText } from '@/lib/typed-text';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { getPitch, type PitchView } from '@/modules/pitch';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { getPitchContact, getResumeSettings } from '@/modules/resumes';
import type { MadeFile } from '@/modules/resumes';
import { isSerifFormat } from '@/modules/resumes/types';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { makeDoor, saidIn, type Basis } from './build';
import { letterFile } from './letter';
import { countRunsSince, insertRun, loadOwn, saveOwn } from './queries';
import { cleanShort, numbered, SHORT_PROMPT, SHORT_SYSTEM, shortSchema } from './shorten';
import {
  FORM_LIMIT,
  FORM_QUESTIONS,
  isStoredDoor,
  LENGTH,
  SHORTEN_PER_DAY,
  TEXT_DOORS,
  type DoorsView,
  type StoredDoor,
  type TextDoor,
} from './types';

export type { DoorsView } from './types';

/**
 * "Send it anywhere": the checked pitch, shaped for LinkedIn, WhatsApp, a cover letter and the
 * questions of an application form. Made by rule from what was already checked, changed as the
 * candidate likes, and sent by them. Rolish sends nothing from here.
 */

export const SHORTEN_TASK = 'doors.shorten';
const DAY_MS = 24 * 60 * 60 * 1000;
const PROJECT_POINTS = 3;
const NOT_FOUND = 'That pitch was not found.';
const STORED: StoredDoor[] = [
  ...TEXT_DOORS,
  ...FORM_QUESTIONS.map((question): StoredDoor => `form:${question}`),
];

interface Clock {
  now?: Date;
}
const firstName = (name: string | null | undefined) =>
  name?.replace(/\s+/g, ' ').trim().split(' ')[0] || null;

/** The pitch and everything a shape is made from. Null: not theirs, or nothing written yet. */
async function loadBasis(userId: number, pitchId: number) {
  const pitch = await getPitch(userId, pitchId);
  if (!pitch?.documents) return null;
  const [profile, preferences, contact] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getPitchContact(userId),
  ]);
  const name = profile?.fullName ?? '';
  const { said, leftOut } = saidIn(pitch, name);
  const job = profile?.experience.find((each) => each.highlights.length > 0);
  const basis: Basis = {
    name,
    roleTitle: pitch.role.title,
    companyName: pitch.company.name,
    isDirect: pitch.role.isDirect,
    toFirstName: firstName(pitch.plan.to?.fullName),
    said,
    project: job
      ? {
          title: job.title,
          company: job.company,
          points: job.highlights.slice(0, PROJECT_POINTS).map(({ text }) => text),
        }
      : null,
    noticePeriodDays: preferences.noticePeriodDays,
    links: contact.filter((item) => item.kind === 'link').map((item) => item.text),
  };
  return { pitch, basis, leftOut, contact: contact.map((item) => item.text) };
}

const isGone = (pitch: PitchView) => pitch.sentAt !== null || pitch.selfSent !== null;

export async function getDoors(
  userId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<DoorsView | null> {
  const found = await loadBasis(userId, pitchId);
  if (!found) return null;
  const [own, runs, settings] = await Promise.all([
    loadOwn(userId, pitchId),
    countRunsSince(userId, new Date(now.getTime() - DAY_MS)),
    getResumeSettings(userId),
  ]);
  const { pitch, basis } = found;
  return {
    pitchId,
    roleTitle: basis.roleTitle,
    companyName: basis.companyName,
    candidateName: basis.name,
    toFirstName: basis.toFirstName,
    texts: Object.fromEntries(
      STORED.map((door) => [door, { made: makeDoor(basis, door), own: own.get(door) ?? null }]),
    ) as DoorsView['texts'],
    leftOut: found.leftOut,
    contact: found.contact,
    look: {
      accent: settings.accent,
      isSerif: isSerifFormat(settings.format),
    },
    isSent: isGone(pitch),
    shortensLeft: Math.max(0, SHORTEN_PER_DAY - runs),
  };
}

const limitOf = (door: StoredDoor) =>
  door.startsWith('form:') ? FORM_LIMIT : LENGTH[door as TextDoor].limit;

/** Their own version of one text. Null, or the same words as made: back to the one by rule. */
export async function saveDoor(
  userId: number,
  pitchId: number,
  door: string,
  body: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  if (!isStoredDoor(door)) throw errors.notFound('That text was not found.');
  const typed = body === null ? null : readInput(typedText(limitOf(door), 'the text'), body);
  const found = await loadBasis(userId, pitchId);
  if (!found) throw errors.notFound(NOT_FOUND);
  const isSame = typed === makeDoor(found.basis, door);
  await saveOwn(userId, pitchId, door, isSame ? null : typed, now);
}

/**
 * The three short texts said more briefly, in one cheap call. What does not hold up against the
 * checked sentences is dropped, and the one made by rule stays.
 */
export async function shortenDoors(
  userId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<{ changed: TextDoor[] }> {
  const found = await loadBasis(userId, pitchId);
  if (!found) throw errors.notFound(NOT_FOUND);
  const { basis } = found;
  if (basis.said.length === 0) {
    throw errors.conflict('Nothing in this pitch is checked yet, so there is nothing to shorten.');
  }
  if (!(await hasAiBudgetFor(SHORTEN_TASK))) {
    throw errors.rateLimited('Rolish has reached its limit for writing today. Try again tomorrow.');
  }
  await inSqlTransaction(async (tx) => {
    await lockKey(tx, `doors:${userId}`);
    if ((await countRunsSince(userId, new Date(now.getTime() - DAY_MS), tx)) >= SHORTEN_PER_DAY) {
      throw errors.rateLimited(`You can ask for this ${SHORTEN_PER_DAY} times a day.`);
    }
    await insertRun(userId, now, tx);
  });
  let written;
  try {
    written = await getPorts().llm.generateStructured({
      task: SHORTEN_TASK,
      quality: 'fast',
      system: SHORT_SYSTEM,
      prompt: SHORT_PROMPT,
      data: [
        { label: 'sentences', text: numbered(basis) },
        { label: 'job', text: `${basis.roleTitle} at ${basis.companyName}` },
      ],
      schema: shortSchema,
      maxOutputTokens: 900,
    });
  } catch (error) {
    const reason = error instanceof LlmError ? error.kind : 'internal';
    getLogger().warn('doors.shorten_failed', { reason });
    throw errors.conflict('That did not work just now. The texts you have are still here.');
  }
  const kept = cleanShort(written, basis, makeDoor);
  for (const { door, body } of kept) await saveOwn(userId, pitchId, door, body, now);
  return { changed: kept.map(({ door }) => door) };
}

/** The cover letter as a file, in the letters and colour of their resume. */
export async function getLetterFile(
  userId: number,
  pitchId: number,
  kind: 'pdf' | 'docx',
): Promise<MadeFile | null> {
  const view = await getDoors(userId, pitchId);
  if (!view) return null;
  const settings = await getResumeSettings(userId);
  const { made, own } = view.texts.letter;
  return letterFile(
    { name: view.candidateName, contact: view.contact, body: own ?? made },
    { format: settings.format, accent: settings.accent },
    kind,
  );
}
