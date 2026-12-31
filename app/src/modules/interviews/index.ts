/**
 * Interviews. A hiring team proposes times for an application and the candidate accepts
 * one; either side can move or cancel it. A candidate can also keep a record of an
 * interview arranged elsewhere, which no company can see. Other modules and routes
 * import from here only.
 *
 * Both sides lock the application first and the interview second, so they take turns.
 */
import { getConfig } from '@/lib/config';
import { recordAudit } from '@/lib/audit';
import type { DbOrTx } from '@/lib/db';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaClock, writeMoment } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { askToNotify, notifyWithLeave, type NoticeLeave } from '@/modules/application-notices';
import {
  CLOSED_STAGES,
  moveStageForward,
  notifyCandidateOfApplication,
  notifyHiringTeam,
  openReplies,
  withCompanyApplication,
  withOwnApplication,
  type HiringActor,
  type SharedApplication,
} from '@/modules/hiring';
import { followStage, listCurrentApplications, sameApplication } from '@/modules/outreach';
import { writeCalendarFile } from './calendar';
import { checkPlace, readChangeNote, readDetails, readOutside, readProposal } from './input';
import {
  claimReminders,
  countForApplication,
  countOutside,
  insertInterview,
  insertSlots,
  inTransaction,
  loadApplicationIdOf,
  loadBooked,
  loadBusy,
  loadForApplication,
  loadForCalendar,
  loadOwn,
  loadOwnPitch,
  loadSlot,
  loadPlannedForCompany,
  loadUpcomingForCompany,
  lockInterview,
  lockKey,
  saveOutcome,
  updateInterview,
  loadOutsidePitchId,
  updateOutside,
  type InterviewRow,
} from './queries';
import {
  clashesWith,
  FORMAT_LABEL,
  MAX_PER_APPLICATION,
  MAX_ROUNDS,
  OUTSIDE_PER_CANDIDATE,
  type InterviewFormat,
  type InterviewOutcome,
  type InterviewSource,
  type OwnInterview,
  type TeamBusy,
  type TeamInterview,
} from './types';

export type { Interview, InterviewSlot, OwnInterview, TeamBusy, TeamInterview } from './types';

/** Job kind. The handler is registered in ./jobs.ts. */
export const INTERVIEW_UPKEEP_JOB = 'interviews.upkeep';

interface Clock {
  now?: Date;
}

/** What is still to come of an application's interviews, as a sentence. Null when nothing is. */
export function openInterviewText(interviews: TeamInterview[]): string | null {
  const open = interviews.filter(
    (each) =>
      each.status === 'proposed' ||
      each.status === 'change_asked' ||
      (each.status === 'booked' && !each.hasStarted),
  );
  const [only] = open;
  if (!only) return null;
  if (open.length > 1) return `${open.length} interviews with them are still to come.`;
  if (only.status === 'booked' && only.startsAt) {
    return `An interview is booked for ${writeMoment(only.startsAt)}, India time.`;
  }
  return only.status === 'change_asked'
    ? 'An interview is being planned: they asked for other times.'
    : 'An interview is being planned: your times wait for their answer.';
}
const NOT_FOUND = 'That interview was not found.';

/** An application that is closed, or a company on hold, leaves only cancelling. */
function assertGoingOn(application: SharedApplication): void {
  if (CLOSED_STAGES.includes(application.stage)) {
    throw errors.conflict('The hiring team has closed this application. You can still cancel.');
  }
  if (!application.isCompanyReviewed) {
    throw errors.conflict(
      'This interview is on hold while Rolish checks the company’s details. You can still cancel it.',
    );
  }
}

async function audit(
  tx: DbOrTx,
  actorUserId: number,
  action: string,
  interviewId: number,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await recordAudit(
    {
      actorUserId,
      action: `interview.${action}`,
      subjectType: 'interview',
      subjectId: interviewId,
      detail,
    },
    tx,
  );
}

/** An interview someone may still change: not cancelled, and not begun. */
async function lockChangeable(
  tx: DbOrTx,
  application: SharedApplication,
  interviewId: number,
  now: Date,
): Promise<InterviewRow> {
  const row = await lockInterview(tx, application.id, interviewId);
  if (!row) throw errors.notFound(NOT_FOUND);
  if (row.status === 'cancelled') throw errors.conflict('This interview was already cancelled.');
  if (row.startsAt && row.startsAt <= now) {
    throw errors.conflict('This interview has already started, so it can’t be changed.');
  }
  return row;
}

async function asTeam<T>(
  actor: HiringActor,
  interviewId: number,
  now: Date,
  work: (tx: DbOrTx, row: InterviewRow, application: SharedApplication) => Promise<T>,
): Promise<T> {
  const applicationId = await loadApplicationIdOf(interviewId, { companyId: actor.companyId });
  if (applicationId === null) throw errors.notFound(NOT_FOUND);
  return withCompanyApplication(actor, applicationId, async (tx, application) =>
    work(tx, await lockChangeable(tx, application, interviewId, now), application),
  );
}

async function asCandidate<T>(
  userId: number,
  interviewId: number,
  now: Date,
  work: (tx: DbOrTx, row: InterviewRow, application: SharedApplication) => Promise<T>,
): Promise<T> {
  const applicationId = await loadApplicationIdOf(interviewId, { candidateUserId: userId });
  if (applicationId === null) throw errors.notFound(NOT_FOUND);
  return withOwnApplication(userId, applicationId, async (tx, application) =>
    work(tx, await lockChangeable(tx, application, interviewId, now), application),
  );
}

// --- the hiring team -------------------------------------------------------------

function assertNotClosed(application: SharedApplication): void {
  if (CLOSED_STAGES.includes(application.stage)) {
    throw errors.conflict('This application is closed. Move it back to a stage first.');
  }
}

async function busyOf(
  db: DbOrTx,
  { companyId, userId }: HiringActor,
  now: Date,
): Promise<TeamBusy[]> {
  return (await loadBusy(db, companyId, now)).map((row) => ({
    interviewId: row.interviewId,
    applicationId: row.applicationId as number,
    kind: row.kind,
    from: indiaClock(row.startsAt),
    to: indiaClock(row.endsAt),
    candidateName: row.candidateName,
    roleTitle: row.roleTitle,
    organiserName: row.organiserName,
    isYours: row.organiserUserId === userId,
  }));
}

/** What the team has booked and on offer, to draw beside the times somebody is choosing. */
export async function listTeamBusy(
  actor: HiringActor,
  { now = new Date() }: Clock = {},
): Promise<TeamBusy[]> {
  return busyOf(getDb(), actor, now);
}

/**
 * The times as they are stored. One that runs into something else of the team's is refused until
 * it is meant, since two people may be interviewing. A time already on offer to another goes to
 * whoever accepts first. One that this person has booked already can only be for somebody else to
 * take, so it may stand beside the first.
 */
async function slotsFor(
  tx: DbOrTx,
  actor: HiringActor,
  proposal: { slots: Date[]; minutes: number; isOverlapMeant: boolean },
  { applicationId, interviewId, now }: { applicationId: number; interviewId?: number; now: Date },
): Promise<{ startsAt: Date; mayOverlap: boolean }[]> {
  // Two teammates offering at once take turns, so the second sees what the first offered.
  await lockKey(tx, `team-times:${actor.companyId}`);
  const busy = (await busyOf(tx, actor, now)).filter((each) => each.interviewId !== interviewId);
  return proposal.slots.map((startsAt) => {
    const end = new Date(startsAt.getTime() + proposal.minutes * 60_000);
    const clashes = clashesWith(indiaClock(startsAt), indiaClock(end), busy);
    const own = clashes.find(
      (each) => each.applicationId === applicationId && each.kind === 'booked',
    );
    if (own) {
      throw errors.conflict(
        `${own.candidateName} already has an interview with you on ${writeMoment(startsAt)}.`,
      );
    }
    const [first] = clashes;
    if (first && !proposal.isOverlapMeant) {
      throw errors.conflict(
        `${writeMoment(startsAt)} is ${first.kind === 'booked' ? 'booked with' : 'offered to'} ${first.candidateName}. Say that you mean it, or choose another time.`,
      );
    }
    return { startsAt, mayOverlap: clashes.some((each) => each.isYours && each.kind === 'booked') };
  });
}

/** Offer the candidate up to five times. The application moves on to Interview. */
export async function proposeInterview(
  actor: HiringActor,
  applicationId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ interviewId: number }> {
  const { slots, isOverlapMeant, ...proposal } = readProposal(input, now);
  const made = await withCompanyApplication(actor, applicationId, async (tx, application) => {
    assertNotClosed(application);
    const count = await countForApplication(tx, applicationId);
    if (count.open > 0) {
      throw errors.conflict('Times are already on offer for this application. Change those first.');
    }
    if (count.total >= MAX_PER_APPLICATION) {
      throw errors.conflict('This application has as many interviews as Rolish can hold.');
    }
    const times = await slotsFor(
      tx,
      actor,
      { slots, minutes: proposal.durationMinutes, isOverlapMeant },
      { applicationId, now },
    );
    const interviewId = await insertInterview(tx, {
      ...proposal,
      source: 'rolish',
      status: 'proposed',
      applicationId,
      companyId: application.companyId,
      companyName: application.companyName,
      roleTitle: application.roleTitle,
      candidateUserId: application.candidateUserId,
      pitchId: application.pitchId,
      organiserUserId: actor.userId,
      createdAt: now,
      updatedAt: now,
    });
    await insertSlots(tx, interviewId, 1, times);
    await openReplies(tx, applicationId, now);
    await moveStageForward(tx, application, 'interview', actor.userId, now);
    await followStage(tx, application.candidateUserId, application.pitchId, 'interview', now);
    await audit(tx, actor.userId, 'proposed', interviewId, { times: slots.length });
    return { interviewId, application, leave: await askToNotify(tx, applicationId, { now }) };
  });
  await tellCandidate(made, {
    subject: 'a hiring team proposed interview times',
    body: 'A hiring team has proposed times for an interview. Open your tracker to choose one or ask for others.',
  });
  return { interviewId: made.interviewId };
}

/** Offer other times. A time that was booked is given up, and earlier offers end. */
export async function proposeNewTimes(
  actor: HiringActor,
  interviewId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const { slots, isOverlapMeant, ...proposal } = readProposal(input, now);
  const changed = await asTeam(actor, interviewId, now, async (tx, row, application) => {
    assertNotClosed(application);
    if (row.round >= MAX_ROUNDS) {
      throw errors.conflict('This one has moved too many times. Cancel it and propose another.');
    }
    if (row.status === 'booked' && (await countForApplication(tx, application.id)).open > 0) {
      throw errors.conflict('Times are already on offer for this application. Settle those first.');
    }
    const times = await slotsFor(
      tx,
      actor,
      { slots, minutes: proposal.durationMinutes, isOverlapMeant },
      { applicationId: application.id, interviewId, now },
    );
    await updateInterview(
      tx,
      interviewId,
      {
        ...proposal,
        ...giveUpTime(row),
        status: 'proposed',
        changeNote: '',
        organiserUserId: actor.userId,
        round: row.round + 1,
        sequence: row.sequence + 1,
      },
      now,
    );
    await insertSlots(tx, interviewId, row.round + 1, times);
    await audit(tx, actor.userId, 'times_changed', interviewId, {
      wasBooked: row.startsAt !== null,
    });
    return { application, leave: await askAbout(tx, row, now) };
  });
  await tellCandidate(changed, {
    subject: 'a hiring team proposed new interview times',
    body: 'A hiring team has proposed new times for an interview. Any earlier time no longer stands. Open your tracker to choose one.',
  });
}
/** Nothing is booked any more. The time that was stays on record, for calendars that hold it. */
const giveUpTime = (row: InterviewRow) => ({
  givenUpStartsAt: row.startsAt ?? row.givenUpStartsAt,
  givenUpEndsAt: row.endsAt ?? row.givenUpEndsAt,
  startsAt: null,
  endsAt: null,
  bookedAt: null,
  remindedDayAt: null,
  remindedHourAt: null,
});

/** Change the link or place, who will be there, or the note. The time stays. */
export async function updateDetails(
  actor: HiringActor,
  interviewId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const details = readDetails(input);
  const changed = await asTeam(actor, interviewId, now, async (tx, row, application) => {
    checkPlace(row.format, details.place);
    const isSame =
      details.place === row.place &&
      details.attendees === row.attendees &&
      details.note === row.note;
    if (isSame) return null;
    await updateInterview(tx, interviewId, { ...details, sequence: row.sequence + 1 }, now);
    await audit(tx, actor.userId, 'details_changed', interviewId);
    return { application, leave: await askToNotify(tx, application.id, { now }) };
  });
  if (!changed) return;
  await tellCandidate(changed, {
    subject: 'the details of an interview changed',
    body: 'A hiring team has changed the details of an interview, such as the link or who will be there. The time is the same. Open your tracker to see them.',
  });
}

export async function cancelAsHiring(
  actor: HiringActor,
  interviewId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const cancelled = await asTeam(actor, interviewId, now, async (tx, row, application) => {
    await updateInterview(
      tx,
      interviewId,
      { status: 'cancelled', cancelledBy: 'hiring', sequence: row.sequence + 1 },
      now,
    );
    await audit(tx, actor.userId, 'cancelled', interviewId, { side: 'hiring' });
    return { application, leave: await askAbout(tx, row, now) };
  });
  await tellCandidate(cancelled, {
    subject: 'an interview was cancelled',
    body: 'A hiring team has cancelled an interview. Open your tracker to see which one.',
  });
}

/** Leave for an email about an interview that was cancelled or moved: always, if it was booked. */
const askAbout = (tx: DbOrTx, row: InterviewRow, now: Date): Promise<NoticeLeave> =>
  askToNotify(tx, row.applicationId as number, { now, isTimeLost: row.status === 'booked' });

const tellCandidate = (
  { application, leave }: { application: SharedApplication; leave: NoticeLeave },
  notice: { subject: string; body: string },
): Promise<void> =>
  notifyWithLeave(leave, application.candidateUserId, {
    ...notice,
    path: `/tracker/${application.pitchId}`,
  });

/** Every interview of one application, open ones first. Empty for another company's, and on hold. */
export async function listForApplication(
  actor: HiringActor,
  applicationId: number,
  { now = new Date() }: Clock = {},
): Promise<TeamInterview[]> {
  return loadForApplication(actor.companyId, applicationId, now);
}

/** The company's booked interviews that have not ended, soonest first. */
export async function listUpcomingForCompany(
  actor: HiringActor,
  { now = new Date() }: Clock = {},
): Promise<TeamInterview[]> {
  return loadUpcomingForCompany(actor.companyId, now);
}

/** Those, and the ones with no time yet: asked for others, or not answered. */
export async function listPlannedForCompany(
  actor: HiringActor,
  { now = new Date() }: Clock = {},
): Promise<TeamInterview[]> {
  return loadPlannedForCompany(actor.companyId, now);
}

// --- the candidate ---------------------------------------------------------------

const isTaken = (error: unknown): string | null => {
  for (let at = error; at instanceof Error; at = at.cause) {
    const { code, constraint } = at as { code?: string; constraint?: string };
    if (code === '23P01') return constraint ?? '';
  }
  return null;
};

/** Take one of the times on offer. The database refuses a time either person already has. */
export async function acceptSlot(
  userId: number,
  interviewId: number,
  slotId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const GONE = 'That time is no longer on offer. Choose one of the times shown now.';
  let booked: InterviewRow | null;
  try {
    booked = await asCandidate(userId, interviewId, now, async (tx, row, application) => {
      assertGoingOn(application);
      const slot = await loadSlot(tx, interviewId, row.round, slotId);
      if (!slot) throw errors.conflict(GONE);
      const { startsAt, mayOverlap } = slot;
      // A second press on the same button.
      if (row.status === 'booked' && row.startsAt?.getTime() === startsAt.getTime()) return null;
      if (row.status !== 'proposed') throw errors.conflict(GONE);
      if (startsAt <= now) throw errors.conflict('That time has passed. Ask for other times.');
      // Two bookings for one person wait for each other here instead of locking up.
      const people = [row.organiserUserId as number, userId].sort((a, b) => a - b);
      for (const person of people) await lockKey(tx, `interview-times:${person}`);
      await updateInterview(
        tx,
        interviewId,
        {
          status: 'booked',
          startsAt,
          endsAt: new Date(startsAt.getTime() + row.durationMinutes * 60_000),
          bookedAt: now,
          mayOverlap,
          givenUpStartsAt: null,
          givenUpEndsAt: null,
          sequence: row.sequence + 1,
        },
        now,
      );
      await audit(tx, userId, 'booked', interviewId);
      return row;
    });
  } catch (error) {
    const constraint = isTaken(error);
    if (constraint === null) throw error;
    throw errors.conflict(
      constraint === 'interviews_candidate_free'
        ? 'You already have an interview at that time. Choose another.'
        : 'That time was just taken. Choose another, or ask for other times.',
    );
  }
  if (booked) {
    await tellTeam(booked, {
      subject: 'a candidate accepted an interview time',
      body: 'A candidate has accepted one of the times you offered. Open the application to see it.',
    });
  }
}

/** Ask for other times, before or after accepting one. A booked time is given up. */
export async function askForOtherTimes(
  userId: number,
  interviewId: number,
  note: unknown,
  { now = new Date() }: Clock = {},
): Promise<void> {
  const changeNote = readChangeNote(note);
  const asked = await asCandidate(userId, interviewId, now, async (tx, row, application) => {
    assertGoingOn(application);
    if (row.status === 'booked' && (await countForApplication(tx, row.applicationId!)).open > 0) {
      throw errors.conflict('This team has other times on offer to you. Answer those first.');
    }
    await updateInterview(
      tx,
      interviewId,
      { ...giveUpTime(row), status: 'change_asked', changeNote, sequence: row.sequence + 1 },
      now,
    );
    await audit(tx, userId, 'change_asked', interviewId, { wasBooked: row.startsAt !== null });
    // Editing the note of a request already made is not news.
    return row.status === 'change_asked' ? null : row;
  });
  if (asked) {
    await tellTeam(asked, {
      subject: 'a candidate asked for other interview times',
      body: 'A candidate can’t make the times you offered and has asked for others. Open the application to offer new ones.',
    });
  }
}

export async function cancelAsCandidate(
  userId: number,
  interviewId: number,
  { now = new Date(), leavingRole }: Clock & { leavingRole?: string } = {},
): Promise<void> {
  const row = await asCandidate(userId, interviewId, now, async (tx, found) => {
    await updateInterview(
      tx,
      interviewId,
      { status: 'cancelled', cancelledBy: 'candidate', sequence: found.sequence + 1 },
      now,
    );
    await audit(tx, userId, 'cancelled', interviewId, { side: 'candidate' });
    return found;
  });
  if (leavingRole !== undefined) {
    // Their application goes in a moment, so the message itself says which interview it was.
    const when = row.startsAt ? ` on ${writeMoment(row.startsAt)}, India time,` : '';
    await notifyHiringTeam(
      { companyId: row.companyId as number, userId: row.organiserUserId as number },
      {
        subject: 'a candidate has left, and an interview is off',
        body: `A candidate has deleted their account. Their interview${when} for “${leavingRole}” is off, and their application is no longer on your list.`,
        path: '/hiring',
      },
    );
    return;
  }
  await tellTeam(row, {
    subject: 'a candidate cancelled an interview',
    body: 'A candidate has cancelled an interview. Open the application to see which one.',
  });
}

const tellTeam = (row: InterviewRow, notice: { subject: string; body: string }): Promise<boolean> =>
  notifyHiringTeam(
    { companyId: row.companyId as number, userId: row.organiserUserId as number },
    { ...notice, path: `/hiring/applications/${row.applicationId}` },
  );

/** Every interview of the caller, arranged here or typed in. Unanswered first, then newest. */
export async function listOwnInterviews(
  userId: number,
  { now = new Date(), pitchId }: Clock & { pitchId?: number } = {},
): Promise<OwnInterview[]> {
  return loadOwn(userId, now, { pitchId });
}

// --- interviews arranged outside Rolish ------------------------------------------

async function outsideValues(tx: DbOrTx, userId: number, input: unknown, now: Date) {
  const { pitchId: chosen, ...typed } = readOutside(input, now);
  // Never a second row for an application that is here: the same company and role is it.
  const same =
    chosen === undefined ? sameApplication(await listCurrentApplications(userId), typed) : null;
  const pitchId = chosen ?? same?.pitchId;
  const pitch = pitchId === undefined ? null : await loadOwnPitch(tx, userId, pitchId);
  if (pitchId !== undefined && !pitch) throw errors.notFound('That pitch was not found.');
  return {
    ...typed,
    ...pitch,
    pitchId: pitchId ?? null,
    endsAt: new Date(typed.startsAt.getTime() + typed.durationMinutes * 60_000),
    bookedAt: now,
    remindedDayAt: null,
    remindedHourAt: null,
  };
}

/** The application it was put with, chosen or found. */
type Joined = { pitchId: number; companyName: string };
const joinedOf = (values: { pitchId: number | null; companyName: string }): Joined | null =>
  values.pitchId === null ? null : { pitchId: values.pitchId, companyName: values.companyName };

/** Keep a record of an interview arranged elsewhere. Only the candidate ever sees it. */
export async function addOutsideInterview(
  userId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ interviewId: number; joined: Joined | null }> {
  return inTransaction(async (tx) => {
    await lockKey(tx, `outside-interviews:${userId}`);
    if ((await countOutside(tx, userId)) >= OUTSIDE_PER_CANDIDATE) {
      throw errors.conflict(`You can keep ${OUTSIDE_PER_CANDIDATE} of these. Remove one first.`);
    }
    const values = await outsideValues(tx, userId, input, now);
    const id = await insertInterview(tx, {
      ...values,
      source: 'outside',
      status: 'booked',
      candidateUserId: userId,
      createdAt: now,
      updatedAt: now,
    });
    if (values.pitchId) await followStage(tx, userId, values.pitchId, 'interview', now);
    await audit(tx, userId, 'added', id);
    return { interviewId: id, joined: joinedOf(values) };
  });
}

export async function updateOutsideInterview(
  userId: number,
  interviewId: number,
  input: unknown,
  { now = new Date() }: Clock = {},
): Promise<{ joined: Joined | null }> {
  return inTransaction(async (tx) => {
    const before = await loadOutsidePitchId(tx, userId, interviewId);
    const values = await outsideValues(tx, userId, input, now);
    if (!(await updateOutside(tx, userId, interviewId, values, now))) {
      throw errors.notFound(NOT_FOUND);
    }
    // Only when it is put there now: a stage they set back themselves stays.
    if (values.pitchId && values.pitchId !== before) {
      await followStage(tx, userId, values.pitchId, 'interview', now);
    }
    return { joined: joinedOf(values) };
  });
}

/** One that stood alone belongs to this application after all. What was typed stays as it is. */
export async function joinOutsideInterview(
  userId: number,
  interviewId: number,
  pitchId: number,
  { now = new Date() }: Clock = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    if (!(await loadOwnPitch(tx, userId, pitchId))) throw errors.notFound(NOT_FOUND);
    if (!(await updateOutside(tx, userId, interviewId, { pitchId }, now))) {
      throw errors.notFound(NOT_FOUND);
    }
    await followStage(tx, userId, pitchId, 'interview', now);
  });
}

export async function removeOutsideInterview(userId: number, interviewId: number): Promise<void> {
  const now = new Date();
  await inTransaction(async (tx) => {
    if (!(await updateOutside(tx, userId, interviewId, { deletedAt: now }, now))) {
      throw errors.notFound(NOT_FOUND);
    }
    await audit(tx, userId, 'removed', interviewId);
  });
}

/**
 * How one that is over went, in the candidate's own words of three. The company is not told.
 * The application it belongs to, for whoever moves that along.
 */
export async function sayHowItWent(
  userId: number,
  interviewId: number,
  outcome: InterviewOutcome,
  { now = new Date() }: Clock = {},
): Promise<{ pitchId: number | null }> {
  const saved = await saveOutcome(userId, interviewId, outcome, now);
  if (!saved) throw errors.notFound(NOT_FOUND);
  return saved;
}

// --- for other parts of Rolish ---------------------------------------------------

export interface BookedInterview {
  id: number;
  source: InterviewSource;
  companyName: string;
  roleTitle: string;
  startsAt: Date;
  endsAt: Date;
  format: InterviewFormat;
  pitchId: number | null;
  applicationId: number | null;
}

/**
 * One candidate's booked interviews, earliest first, optionally those starting in a time
 * range. For the notetaker: it has no link, note or name of who will be there.
 */
export async function listBookedInterviews(
  userId: number,
  range: { from?: Date; to?: Date } = {},
): Promise<BookedInterview[]> {
  return loadBooked(userId, range);
}

/**
 * The calendar file for one side of an interview: the entry while a time is booked, and
 * one that takes it out again once that time no longer stands. Null when there is neither,
 * and for a booked interview of a company on hold. That company's team is given none at all.
 */
export async function getCalendarFile(
  reader: { kind: 'hiring'; actor: HiringActor } | { kind: 'candidate'; userId: number },
  interviewId: number,
): Promise<string | null> {
  const found = await loadForCalendar(
    interviewId,
    reader.kind === 'hiring'
      ? { companyId: reader.actor.companyId }
      : { candidateUserId: reader.userId },
  );
  if (!found) return null;
  const { interview: row, candidateName, mayAct } = found;
  const isCancelled = row.status !== 'booked';
  // The entry that goes away names the candidate too, so a team on hold gets neither.
  if (!mayAct && (!isCancelled || reader.kind === 'hiring')) return null;
  const startsAt = row.startsAt ?? row.givenUpStartsAt;
  const endsAt = row.endsAt ?? row.givenUpEndsAt;
  if (!startsAt || !endsAt) return null;
  return writeCalendarFile({
    uid: `interview-${row.id}@rolish`,
    sequence: row.sequence,
    startsAt,
    endsAt,
    title:
      reader.kind === 'hiring'
        ? `Interview: ${candidateName}, ${row.roleTitle}`
        : `Interview: ${row.roleTitle} at ${row.companyName}`,
    // An entry that only goes away needs no link and no words.
    description: isCancelled
      ? ''
      : [
          FORMAT_LABEL[row.format],
          row.attendees && `Who will be there: ${row.attendees}`,
          row.note,
          reader.kind === 'candidate' &&
            `Get ready and take notes: ${getConfig().appUrl}/notetaker/record?interview=${row.id}`,
        ]
          .filter(Boolean)
          .join('\n'),
    location: isCancelled ? '' : row.place,
    isCancelled,
    writtenAt: row.updatedAt,
  });
}

// --- the worker ------------------------------------------------------------------

async function remind(kind: 'day' | 'hour', now: Date): Promise<number> {
  const due = await claimReminders(kind, now);
  for (const row of due) {
    const when = `${writeMoment(row.startsAt as Date)} India time`;
    const subject =
      kind === 'day' ? 'an interview is coming up' : 'an interview starts within the hour';
    await notifyCandidateOfApplication(row.candidateUserId, {
      subject,
      body: `You have an interview on ${when}. Open Rolish for the details.`,
      path: '/offers',
    });
    if (row.source === 'rolish') {
      await notifyHiringTeam(
        { companyId: row.companyId as number, userId: row.organiserUserId as number },
        {
          subject,
          body: `You have an interview on ${when}.${row.hasPlace ? '' : ' You have not added a link or number yet, so the candidate can’t join.'}`,
          path: `/hiring/applications/${row.applicationId}`,
        },
      );
    }
  }
  return due.length;
}

/** The recurring run: send the reminders that are due. Safe to repeat or run twice at once. */
export async function runInterviewUpkeep({ now = new Date() }: Clock = {}): Promise<number> {
  const reminded = (await remind('day', now)) + (await remind('hour', now));
  if (reminded > 0) getLogger().info('interviews.reminded', { count: reminded });
  return reminded;
}
