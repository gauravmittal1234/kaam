import { listOwnApplications } from '@/modules/hiring';
import { listBookedInterviews } from '@/modules/interviews';
import { listTracker, type TrackerStage } from '@/modules/outreach';
import { assertCandidate } from './access';
import { LIMITS, type EmployerCheckResponse, type Interview } from './contract';
import { findEmployerPolicy } from './employer-policies';
import { refuse } from './failure';

/**
 * The interviews a recording can be linked to: the candidate's own pitches that reached
 * somebody and are still open, and the interviews they have booked. One that belongs to a
 * pitch is offered as that pitch. Company and role names only.
 */

const OPEN_STAGES: TrackerStage[] = ['sent', 'replied', 'interview', 'offer'];

const nameOf = (text: string, fallback: string) =>
  text.replace(/\s+/g, ' ').trim().slice(0, 120).trim() || fallback;

/** How long after it took place a booked interview without a pitch is still offered. */
const OFFERED_AFTER_MS = 7 * 86_400_000;

/** What a recording is kept with: a pitch, or a booked interview that has none. */
export interface RecordingLink {
  pitchId: number | null;
  bookedInterviewId: number | null;
}

interface Linkable extends Interview, RecordingLink {
  isOpen: boolean;
  at: Date;
}

async function linkable(userId: number): Promise<Linkable[]> {
  const [tracker, applications, booked] = await Promise.all([
    listTracker(userId),
    listOwnApplications(userId),
    listBookedInterviews(userId),
  ]);
  const reached = new Map(applications.map((item) => [item.pitchId, item]));
  const withInterview = new Set(booked.map((item) => item.pitchId));
  const pitches = tracker.items
    .filter(
      (item) =>
        item.sentAt !== null ||
        item.selfSent !== null ||
        reached.has(item.pitchId) ||
        withInterview.has(item.pitchId),
    )
    .map((item): Linkable => {
      const application = reached.get(item.pitchId);
      const isClosed =
        ['closed', 'not_a_fit', 'withdrawn'].includes(item.stage) ||
        ['hired', 'not_moving_forward'].includes(application?.stage ?? '');
      return {
        id: `int_${item.pitchId}`,
        pitchId: item.pitchId,
        bookedInterviewId: null,
        companyName: nameOf(item.companyName, 'Company'),
        roleTitle: nameOf(item.roleTitle, 'Role'),
        isOpen:
          !isClosed &&
          (OPEN_STAGES.includes(item.stage) ||
            application !== undefined ||
            withInterview.has(item.pitchId)),
        at: item.lastAt ?? item.sentAt ?? application?.receivedAt ?? new Date(0),
      };
    });
  const listed = new Set(pitches.map((item) => item.pitchId));
  const others = booked
    .filter((item) => item.pitchId === null || !listed.has(item.pitchId))
    .map((item): Linkable => ({
      id: `booked_${item.id}`,
      pitchId: null,
      bookedInterviewId: item.id,
      companyName: nameOf(item.companyName, 'Company'),
      roleTitle: nameOf(item.roleTitle, 'Role'),
      isOpen: item.endsAt.getTime() > Date.now() - OFFERED_AFTER_MS,
      at: item.startsAt,
    }));
  return [...pitches, ...others].sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function listInterviews(userId: number): Promise<Interview[]> {
  await assertCandidate(userId);
  return (await linkable(userId))
    .filter((item) => item.isOpen)
    .slice(0, LIMITS.maxInterviews)
    .map(({ id, companyName, roleTitle }) => ({ id, companyName, roleTitle }));
}

export interface InterviewChoice extends Interview {
  /** The employer does not let candidates use notetakers. */
  isForbidden: boolean;
}

/** For the page that records: what it can belong to, and whose employer forbids it. */
export async function listInterviewChoices(userId: number): Promise<InterviewChoice[]> {
  return (await listInterviews(userId)).map((item) => ({
    ...item,
    isForbidden: findEmployerPolicy(item.companyName)?.policy === 'forbids',
  }));
}

/** The caller's own interview by its id, open or closed. Anyone else's is "not found". */
export async function ownInterview(
  userId: number,
  interviewId: string,
): Promise<Interview & RecordingLink> {
  const found = (await linkable(userId)).find((item) => item.id === interviewId);
  if (!found) throw refuse.notFound();
  return found;
}

export async function checkEmployer(
  userId: number,
  interviewId: string,
): Promise<EmployerCheckResponse> {
  await assertCandidate(userId);
  const { companyName } = await ownInterview(userId, interviewId);
  return { policy: findEmployerPolicy(companyName)?.policy ?? 'no_known_rule', companyName };
}

/** Finds the company and role a recording belongs to, for showing it. Closed ones too. */
export async function interviewNames(
  userId: number,
): Promise<(link: RecordingLink) => { companyName: string; roleTitle: string } | undefined> {
  const all = await linkable(userId);
  return ({ pitchId, bookedInterviewId }) =>
    all.find((item) =>
      pitchId !== null
        ? item.pitchId === pitchId
        : bookedInterviewId !== null && item.bookedInterviewId === bookedInterviewId,
    );
}
