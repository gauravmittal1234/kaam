import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { indiaDate, writeDay } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { listOwnInterviews } from '@/modules/interviews';
import { getTrackerPitch, isEnded } from '@/modules/outreach';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import {
  claimEmail,
  finish,
  listDueOf,
  listToLookAt,
  loadOpen,
  moveTo,
  releaseEmail,
  replaceOpen,
  type ReminderRow,
} from './queries';
import { momentFor, morningBefore, NOTE_LIMIT, REMIND_CHOICES, type RemindChoice } from './when';

/**
 * "Remind me" on an application: one open reminder each, with an optional note only the
 * candidate sees. It shows in the app when its day comes and sends one email that names
 * nobody. It is over when they say so, or when the application is.
 */

export const REMINDERS_JOB = 'reminders.upkeep';
const AT_ONCE = 200;
const CHOICE_LABEL: Record<RemindChoice, string> = {
  tomorrow: 'Tomorrow',
  three_days: 'In three days',
  next_week: 'Next week',
  before_interview: 'The day before the interview',
  date: 'Another day',
};

interface Clock {
  now?: Date;
}

export interface Reminder {
  pitchId: number;
  remindAt: Date;
  note: string | null;
  isBeforeInterview: boolean;
  isDue: boolean;
}

const view = (row: ReminderRow, now: Date): Reminder => ({
  pitchId: row.pitchId,
  remindAt: row.remindAt,
  note: row.note,
  isBeforeInterview: row.interviewId !== null,
  isDue: row.remindAt <= now,
});

export async function getReminder(
  userId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<Reminder | null> {
  const row = await loadOpen(userId, pitchId);
  return row ? view(row, now) : null;
}

/** The ones whose day has come. Whoever shows them leaves out applications that are over. */
export async function listDueReminders(
  userId: number,
  { now = new Date() }: Clock = {},
): Promise<Reminder[]> {
  return (await listDueOf(userId, now)).map((row) => view(row, now));
}

/** The next booked interview of an application whose morning before is still to come. */
async function interviewAhead(userId: number, pitchId: number, now: Date) {
  return (
    (await listOwnInterviews(userId, { now, pitchId }))
      .filter((item) => item.status === 'booked' && item.startsAt)
      .sort((a, b) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime())
      .find((item) => morningBefore(item.startsAt as Date, now) !== null) ?? null
  );
}

/** What can be chosen for an application now, each with the day it comes to. */
export async function listChoices(
  userId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<{ choice: RemindChoice; label: string; day: string | null }[]> {
  const interview = await interviewAhead(userId, pitchId, now);
  return REMIND_CHOICES.flatMap((choice) => {
    const at = momentFor(choice, { now, interviewAt: interview?.startsAt });
    if (!at && choice !== 'date') return [];
    return [{ choice, label: CHOICE_LABEL[choice], day: at && writeDay(indiaDate(at)) }];
  });
}

const inputSchema = z.object({
  choice: z.enum(REMIND_CHOICES),
  day: z.string().max(10).nullish(),
  note: z.string().max(2000).nullish(),
});

export async function setReminder(
  userId: number,
  pitchId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('Choose when to be reminded.');
  const { choice, day } = parsed.data;
  const note = (parsed.data.note ?? '')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (note.length > NOTE_LIMIT)
    throw errors.validation(`Keep the note under ${NOTE_LIMIT} characters.`);
  const pitch = await getTrackerPitch(userId, pitchId, { now });
  if (!pitch) throw errors.notFound('That application was not found.');
  if (isEnded(pitch.stage)) throw errors.conflict('This application has ended.');
  const interview =
    choice === 'before_interview' ? await interviewAhead(userId, pitchId, now) : null;
  const remindAt = momentFor(choice, { now, day, interviewAt: interview?.startsAt });
  if (!remindAt)
    throw errors.validation(
      choice === 'before_interview'
        ? 'There is no booked interview far enough ahead. Choose another day.'
        : 'Choose a day from tomorrow on, within a year.',
    );
  await replaceOpen(
    { userId, pitchId, interviewId: interview?.id ?? null, remindAt, note: note || null },
    now,
  );
}

/** Done with, by the candidate or because the application is over. Fine when there is none. */
export async function clearReminder(
  userId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  await finish(userId, pitchId, now);
}

/**
 * The recurring run: move those that hang on an interview along with it, clear those whose
 * application or interview is over, and send each due one once.
 */
export async function runReminders({ now = new Date() }: Clock = {}): Promise<number> {
  let sent = 0;
  for (const row of await listToLookAt(now, AT_ONCE)) {
    try {
      if (row.interviewId !== null && !(await followInterview(row, now))) continue;
      if (row.remindAt > now) continue;
      const pitch = await getTrackerPitch(row.userId, row.pitchId, { now });
      if (!pitch || isEnded(pitch.stage)) {
        await finish(row.userId, row.pitchId, now);
        continue;
      }
      if (await send(row, now)) sent += 1;
    } catch (error) {
      getLogger().warn('reminders.not_looked_at', { reminderId: row.id, err: error });
    }
  }
  return sent;
}

/** False when there is nothing more to do for it in this run. */
async function followInterview(row: ReminderRow, now: Date): Promise<boolean> {
  const interview = (await listOwnInterviews(row.userId, { now })).find(
    (item) => item.id === row.interviewId,
  );
  if (interview?.status === 'booked' && interview.startsAt && interview.startsAt > now) {
    const at = morningBefore(interview.startsAt, new Date(0)) as Date;
    if (at.getTime() === row.remindAt.getTime()) return true;
    await moveTo(row.id, at, now);
    return false;
  }
  // A new time is being agreed: it waits. Called off, or over: there is nothing to remind of.
  if (interview?.status !== 'proposed') await finish(row.userId, row.pitchId, now);
  return false;
}

async function send(row: ReminderRow, now: Date): Promise<boolean> {
  const person = await claimEmail(row.id, now);
  if (!person) return false;
  const { appName, appUrl } = getConfig();
  try {
    await getPorts().notify.send({
      channel: 'email',
      to: person.email,
      subject: `${appName}: the reminder you asked for`,
      body: `You asked to be reminded about one of your applications today.${
        row.note ? ' Your note is there.' : ''
      }\n\n${appUrl}/tracker/${row.pitchId}`,
    });
    return true;
  } catch (error) {
    // In doubt means it may have gone out: then once is enough. Otherwise the next run tries.
    if (!(error instanceof NoticeInDoubt)) await releaseEmail(row.id);
    getLogger().warn('reminders.not_sent', { reminderId: row.id, err: error });
    return false;
  }
}
