import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { inSqlTransaction } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { indiaClock, indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { readInput } from '@/lib/typed-text';
import { listOwnInterviews } from '@/modules/interviews';
import { getConversation, saveReplyDraft } from '@/modules/outreach';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import * as store from './queries';
import { debriefInput, type Debrief, type DuePromise, type InterviewToWrite } from './types';

export type { Debrief, DuePromise } from './types';

/**
 * What the candidate writes down after an interview: what was asked, how it went, and what was
 * promised. Only they ever see it. A promise with a day shows on Home when the day comes and
 * sends one email that names nobody.
 */

export const DEBRIEF_REMIND_JOB = 'debrief.remind';
const LISTED = 100;
const AT_ONCE = 500;
/** Nobody wants the email in the night. */
const FROM_HOUR = 8;
const NOT_FOUND = 'Those notes were not found.';

interface Clock {
  now?: Date;
}

export const getDebrief = (userId: number, id: number): Promise<Debrief | null> =>
  store.loadOwn(userId, id);
export const listDebriefs = (userId: number): Promise<Debrief[]> => store.listOwn(userId, LISTED);
export const findDebriefForInterview = (
  userId: number,
  interviewId: number,
): Promise<number | null> => store.idForInterview(userId, interviewId);
export const listDuePromises = (
  userId: number,
  { now = new Date() }: Clock = {},
): Promise<DuePromise[]> => store.listDue(userId, indiaDate(now));

const CHOICES = 6;
/** Interviews that were held and have no notes yet, newest first: what new notes may be about. */
export async function listUnwritten(
  userId: number,
  { now = new Date() }: Clock = {},
): Promise<InterviewToWrite[]> {
  const [notes, interviews] = await Promise.all([
    listDebriefs(userId),
    listOwnInterviews(userId, { now }),
  ]);
  const written = new Set(notes.map((note) => note.interviewId));
  return interviews
    .filter((each) => each.status === 'booked' && each.hasStarted && !written.has(each.id))
    .flatMap(({ id, companyName, roleTitle, attendees, startsAt }) =>
      startsAt
        ? [
            {
              id,
              companyName,
              roleTitle,
              heldOn: indiaDate(startsAt),
              met: attendees.slice(0, 200),
            },
          ]
        : [],
    )
    .sort((a, b) => (a.heldOn < b.heldOn ? 1 : -1))
    .slice(0, CHOICES);
}

/** A new note, or all of one written again. */
export async function saveDebrief(
  userId: number,
  id: number | null,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ id: number }> {
  const typed = readInput(debriefInput, input);
  if (typed.heldOn > indiaDate(now)) {
    throw errors.validation('That day is still to come. Write this after the interview.');
  }
  // A line left empty was never meant.
  const questions = typed.questions.filter(({ text }) => text !== '');
  const promises = typed.promises.filter(({ what }) => what !== '');
  // Which interview it is about is said once. Notes written before it was said can still say it.
  const isNamed = id === null || (await store.loadOwn(userId, id))?.interviewId === null;
  const interview =
    isNamed && typed.interviewId !== null
      ? (await listOwnInterviews(userId, { now })).find((each) => each.id === typed.interviewId)
      : null;
  if (interview === undefined) throw errors.notFound('That interview was not found.');
  const written = {
    ...typed,
    questions,
    interviewId: interview?.id ?? null,
    pitchId: interview?.pitchId ?? null,
  };
  return inSqlTransaction(async (tx) => {
    let own = id;
    if (interview && (await store.idForInterview(userId, interview.id, tx)) !== null) {
      throw errors.conflict('You already have notes for this interview.');
    }
    if (own === null) {
      own = await store.insert(tx, userId, written);
    } else {
      if (!(await store.loadOwn(userId, own, tx))) throw errors.notFound(NOT_FOUND);
      await store.update(tx, own, written, now);
      if (interview) await store.link(tx, own, written);
    }
    await store.savePromises(tx, own, promises, now);
    return { id: own };
  });
}

export async function markPromise(
  userId: number,
  promiseId: number,
  isDone: boolean,
  { now = new Date() }: Clock = {},
): Promise<void> {
  if (!(await store.setDone(userId, promiseId, isDone, now))) {
    throw errors.notFound('That promise was not found.');
  }
}

export async function deleteDebrief(userId: number, id: number): Promise<void> {
  if (!(await store.remove(userId, id))) throw errors.notFound(NOT_FOUND);
  await recordAudit({
    actorUserId: userId,
    action: 'debrief.deleted',
    subjectType: 'debrief',
    subjectId: id,
  });
}

/** Whether the thank-you can go into a reply: somebody wrote back, and no reply is open. */
export async function canDraftReply(userId: number, debrief: Debrief): Promise<boolean> {
  if (debrief.pitchId === null) return false;
  const conversation = await getConversation(userId, debrief.pitchId);
  return Boolean(conversation?.replyTo) && !conversation?.draft;
}

/** The thank-you as a reply draft. Nothing is sent: it waits on Messages for their approval. */
export async function draftThanks(
  userId: number,
  id: number,
  text: string,
): Promise<{ pitchId: number }> {
  const debrief = await store.loadOwn(userId, id);
  if (!debrief) throw errors.notFound(NOT_FOUND);
  const body = text.trim();
  if (body === '' || body.length > 2000) {
    throw errors.validation('Write a mail of up to 2,000 characters.');
  }
  if (debrief.pitchId === null || !(await canDraftReply(userId, debrief))) {
    throw errors.conflict('There is no open conversation to put it in. Copy it instead.');
  }
  await saveReplyDraft(userId, debrief.pitchId, { body });
  return { pitchId: debrief.pitchId };
}

/** The recurring run: one email to each person who promised something for today. */
export async function remindOfPromises({ now = new Date() }: Clock = {}): Promise<number> {
  if (Number(indiaClock(now).slice(11, 13)) < FROM_HOUR) return 0;
  const { appName, appUrl } = getConfig();
  let sent = 0;
  for (const { email, ids } of await store.claimDue(indiaDate(now), now, AT_ONCE)) {
    try {
      await getPorts().notify.send({
        channel: 'email',
        to: email,
        subject: `${appName}: a promise from your interview is due today`,
        body: `You wrote down something that was promised for today after an interview. It is in your interview notes.\n\n${appUrl}/notetaker`,
      });
      sent += 1;
    } catch (error) {
      // In doubt means it may have gone out: then once is enough. Otherwise the next run tries.
      if (!(error instanceof NoticeInDoubt)) await store.release(ids);
      getLogger().warn('debrief.not_reminded', { promises: ids.length, err: error });
    }
  }
  return sent;
}
