/**
 * The guide for somebody new: the "Get started" path on Home and one tip at a time beside the
 * control it is about. What a person has done is read from other modules through their own
 * indexes; only what they closed or chose about the guide is stored here.
 */
import { cache } from 'react';
import type { AccountKind, User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { hasWeeklyGoal } from '@/modules/funnel';
import {
  getCompanyStanding,
  listCompanyRoles,
  listConversations,
  listTeam,
  type HiringActor,
} from '@/modules/hiring';
import { listSentApplications } from '@/modules/outreach';
import { listPitches } from '@/modules/pitch';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';
import { hasMadeResume } from '@/modules/resumes';
import {
  addMark,
  closeTour,
  countTours,
  finishTour,
  loadMarks,
  loadTour,
  moveTour,
  removeMark,
  startOver,
  startTour,
  type TourTotals,
} from './queries';
import { isPathShown, isSetUp as hasSetUp, pathFor } from './steps';
import { isNew, isTipOn, TIPS, tipsFor } from './tips';
import { LAST, tourStops, WELCOME, type TourView } from './tour/stops';
import {
  PATH_FINISHED,
  PATH_HIDDEN,
  TEAM_SKIPPED,
  tipMark,
  TIPS_AGAIN,
  type CandidateFacts,
  type Facts,
  type GuidePath,
  type HiringFacts,
  type TipView,
} from './types';

export type { CandidateFacts, Facts, GuidePath, HiringFacts, TipView } from './types';
export { isFinished } from './steps';
export { tourHref, type TourView } from './tour/stops';

/** Looked up once a request, however many parts of the page ask. */
const marksOf = cache(loadMarks);

const candidateFacts = cache(async (userId: number): Promise<CandidateFacts> => {
  const [profile, preferences, onboarding, pitches, sent, hasResume, hasGoal] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getOnboardingState(userId),
    listPitches(userId),
    listSentApplications(userId),
    hasMadeResume(userId),
    hasWeeklyGoal(userId),
  ]);
  return {
    kind: 'candidate',
    hasStarted: onboarding.stage !== 'start',
    hasProfile: profile !== null,
    hasPreferences: preferences.isSaved,
    hasPitch: pitches.length > 0,
    sent: sent.length,
    hasResume,
    hasGoal,
  };
});

const NOT_VERIFIED: HiringFacts = {
  kind: 'hiring',
  isVerified: false,
  isReviewed: false,
  hasRole: false,
  foundRoles: 0,
  applicants: 0,
  answered: 0,
  teammates: 0,
};

const hiringFacts = cache(async (actor: HiringActor | null): Promise<HiringFacts> => {
  if (!actor) return NOT_VERIFIED;
  const [standing, roles, conversations, team] = await Promise.all([
    getCompanyStanding(actor.companyId),
    listCompanyRoles(actor),
    listConversations(actor),
    listTeam(actor),
  ]);
  const applicants = roles.reduce((sum, role) => sum + role.total, 0);
  const moved = applicants - roles.reduce((sum, role) => sum + role.counts.new, 0);
  return {
    kind: 'hiring',
    isVerified: true,
    isReviewed: standing?.isReviewed ?? false,
    hasRole: roles.some((role) => role.isEditable),
    foundRoles: roles.filter((role) => role.isOpen && !role.isEditable).length,
    applicants,
    // A candidate can only write once the team has, so a conversation is an answer.
    answered: Math.max(moved, conversations.length),
    teammates: team.filter((member) => !member.isYou).length,
  };
});

export interface GuideView<F extends Facts = Facts> {
  facts: F;
  path: GuidePath;
}

/** Null once it is over or put away. That is asked first: most people cost one small query. */
async function guideOf<F extends Facts>(
  userId: number,
  isSetUp: boolean,
  read: () => Promise<F>,
): Promise<GuideView<F> | null> {
  const marks = await marksOf(userId);
  if (isSetUp && (marks.has(PATH_FINISHED) || marks.has(PATH_HIDDEN))) return null;
  const facts = await read();
  return isPathShown(facts, marks) ? { facts, path: pathFor(facts, marks) } : null;
}

/** `isSetUp`: there is a profile and there are preferences. */
export const getCandidateGuide = (userId: number, isSetUp: boolean) =>
  guideOf(userId, isSetUp, () => candidateFacts(userId));

export const getHiringGuide = (userId: number, actor: HiringActor | null) =>
  guideOf(userId, actor !== null, () => hiringFacts(actor));

/** Whether the path was put away and can be brought back. */
export async function isPathHidden(userId: number): Promise<boolean> {
  const marks = await marksOf(userId);
  return marks.has(PATH_HIDDEN) && !marks.has(PATH_FINISHED);
}

/** For the frame of every screen. Costs one small query for somebody who is not new. */
export async function listTips(
  user: Pick<User, 'id' | 'createdAt'>,
  facts: () => Promise<Facts>,
  { now = new Date() }: { now?: Date } = {},
): Promise<TipView[]> {
  const marks = await marksOf(user.id);
  if (!marks.has(TIPS_AGAIN) && !isNew(user.createdAt, now)) return [];
  return tipsFor(await facts(), marks, { joinedAt: user.createdAt, now });
}
/** Whether a tip is about to open on this page, so that nothing else asks for attention there. */
export const hasTipAt = async (user: Pick<User, 'id' | 'createdAt'>, pathname: string) =>
  (await listTips(user, candidateFactsOf(user.id))).some((tip) =>
    isTipOn(tip, pathname, new URLSearchParams()),
  );
export const candidateFactsOf = (userId: number) => () => candidateFacts(userId);
export const hiringFactsOf = (actor: HiringActor | null) => () => hiringFacts(actor);

// --- what a person says about the guide ---------------------------------------------------

export async function closeTip(userId: number, id: unknown): Promise<void> {
  if (!TIPS.some((tip) => tip.id === id)) throw errors.validation('There is no such tip.');
  await addMark(userId, tipMark(id as string));
}
export const hidePath = (userId: number) => addMark(userId, PATH_HIDDEN);
export const showPath = (userId: number) => removeMark(userId, PATH_HIDDEN);
export const finishPath = (userId: number) => addMark(userId, PATH_FINISHED);
export const skipTeam = (userId: number) => addMark(userId, TEAM_SKIPPED);
/** The way back, from "How Rolish works". */
export const showTipsAgain = (userId: number) => startOver(userId);

// --- the guided tour ------------------------------------------------------------------------

const tourOf = cache(loadTour);

/**
 * Where a person is in the tour, for the frame of every screen. Somebody new who has not answered
 * the welcome card is offered it; everybody else costs one small query. `findJob` is asked only on
 * the way: the tour shows them a real job of their own.
 */
export async function getTour(
  user: Pick<User, 'id' | 'kind' | 'createdAt' | 'displayName'>,
  {
    facts,
    findJob = async () => null,
    now = new Date(),
  }: {
    facts: () => Promise<Facts>;
    findJob?: () => Promise<number | null>;
    now?: Date;
  },
): Promise<TourView> {
  const row = await tourOf(user.id);
  const state = row
    ? row.status === 'running'
      ? 'running'
      : 'rest'
    : isNew(user.createdAt, now)
      ? 'offer'
      : 'rest';
  return {
    side: user.kind,
    state,
    stop: row?.stop ?? null,
    jobId: state === 'running' ? await findJob() : null,
    isSetUp: state === 'offer' ? hasSetUp(await facts()) : true,
    name: user.displayName?.trim().split(/\s+/)[0] || null,
  };
}

type Tourist = Pick<User, 'id' | 'kind'>;

/** A stop of this side by its name. Anything else is refused. */
function stopOf(kind: AccountKind, id: unknown) {
  const stop = tourStops(kind).find((one) => one.id === id);
  if (!stop) throw errors.validation('There is no such stop.');
  return stop;
}
const markTips = (userId: number, tips: readonly string[] = []) =>
  Promise.all(tips.map((tip) => addMark(userId, tipMark(tip))));

export async function beginTour({ id, kind }: Tourist): Promise<void> {
  const first = tourStops(kind)[0]!;
  await startTour(id, first.id);
  await markTips(id, first.tips);
}
/** They have come to a stop. A tip that says the same is then seen as well. */
export async function goToStop({ id, kind }: Tourist, to: unknown): Promise<void> {
  if (to === LAST) {
    await moveTour(id, LAST);
    return;
  }
  const stop = stopOf(kind, to);
  if (await moveTour(id, stop.id)) await markTips(id, stop.tips);
}
export async function endTour({ id, kind }: Tourist, at: unknown): Promise<void> {
  if (at === LAST) await finishTour(id, LAST);
  else await closeTour(id, at === WELCOME ? WELCOME : stopOf(kind, at).id);
}

export interface TourCount {
  side: AccountKind;
  started: number;
  finished: number;
  /** In the order of the tour, with only the places where somebody left. */
  closedAt: { title: string; people: number }[];
}
/** For staff: how many people, and where they stopped. No names. */
export async function getTourCounts(): Promise<TourCount[]> {
  const totals = await countTours();
  return (['candidate', 'hiring'] as const).map((side) => {
    const { started, finished, closedAt }: TourTotals = totals[side];
    const places = [
      { id: WELCOME, title: 'Not now, at the welcome' },
      ...tourStops(side).map(({ id, title }, index) => ({ id, title: `${index + 1}. ${title}` })),
      { id: LAST, title: 'The last card' },
    ];
    return {
      side,
      started,
      finished,
      closedAt: places.flatMap(({ id, title }) => {
        const people = closedAt.get(id);
        return people ? [{ title, people }] : [];
      }),
    };
  });
}
