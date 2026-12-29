import type { HiringActor } from './access';
import type { SharedFacts } from '@/lib/shared-facts';
import { backgroundOf, type Background } from './background';
import { countWaiting, loadApplicants, loadCompanyThreads } from './application-queries';
import { loadAnswers, loadCompanyQuestions } from './questions';
import {
  answersFit,
  choicesFor,
  fits,
  inOrder,
  isNarrowed,
  NOT_NARROWED,
  type NarrowChoices,
  type Narrowing,
} from './narrow';
import { emptyStageCounts, APPLICANTS_SHOWN, CONVERSATIONS_SHOWN } from './types';
import { listCompanyRoles, type CompanyRoleSummary } from './roles';
import type { ApplicationSource, ApplicationStage, MessageSide } from './schema';
import { needsOf, NEED_KINDS, type NeedKind } from './next-move';
import { headlineOf, ideaOf } from './sent-text';
import { mayReadApplicants } from './standing';

/**
 * What waits for a company, across its roles: the home's list, everyone who applied, the
 * conversations and the badges. Every function takes the `HiringActor` the guard made and
 * reads that company's applications only. While the company is on hold or not reviewed yet
 * there is nothing here.
 */

/** One thing an application needs from the company, and since when. */
export type Need =
  | { kind: 'times_asked'; at: Date; /** Typed by the candidate: text only. */ note: string }
  | { kind: Exclude<NeedKind, 'times_asked'>; at: Date };

export interface Applicant {
  applicationId: number;
  candidateName: string;
  /** What they say they do, from the top of the resume they sent. */
  headline: string | null;
  /** The job they hold and the years behind them, as that resume states them. */
  background: Background;
  /** What they ticked to share when they applied. */
  shared: SharedFacts;
  /** Their idea for the team, in one line: the title of the case study they sent. */
  idea: string;
  roleId: number;
  roleTitle: string;
  stage: ApplicationStage;
  source: ApplicationSource;
  receivedAt: Date;
  needs: Need[];
}

export interface ApplicantList {
  items: Applicant[];
  /**
   * By stage, of the people who fit the search and the filters, for the chosen role or for all
   * of them. Not narrowed by the chosen stage.
   */
  counts: Record<ApplicationStage, number>;
  total: number;
  /** Before the search and the filters. */
  everyone: number;
  choices: NarrowChoices;
  /** The roles someone applied to, for the filter. */
  roles: { roleId: number; title: string; isOpen: boolean; total: number }[];
}

type Row = Awaited<ReturnType<typeof loadApplicants>>[number];

const SINCE: Record<NeedKind, (row: Row) => Date | null> = {
  times_asked: (row) => row.timesAskedAt,
  offer_accepted: (row) => row.offerAnsweredAt,
  offer_declined: (row) => row.offerAnsweredAt,
  unanswered_message: (row) => row.unansweredAt,
  interview_over: (row) => row.interviewEndedAt,
  new_application: (row) => row.receivedAt,
  offer_to_make: (row) => row.stageChangedAt,
  interview_to_plan: (row) => row.stageChangedAt,
};

/** What `needsOf` finds, with the moment each began. */
const needsWithTimes = (row: Row): Need[] =>
  needsOf(row).map((kind) => {
    const at = SINCE[kind](row) ?? row.receivedAt;
    return kind === 'times_asked' ? { kind, at, note: row.timesAskedNote ?? '' } : { kind, at };
  });

const toApplicant = (row: Row): Applicant => ({
  applicationId: row.applicationId,
  candidateName: row.candidateName,
  headline: headlineOf(row.resumeOutline, row.candidateName),
  background: backgroundOf(row.resumeOutline),
  shared: row.shared,
  idea: ideaOf(row),
  roleId: row.roleId,
  roleTitle: row.roleTitle,
  stage: row.stage,
  source: row.source,
  receivedAt: row.receivedAt,
  needs: needsWithTimes(row),
});

/** Everyone who applied to the caller's company, whoever needs something first. */
export async function listApplicants(
  actor: HiringActor,
  filter: { roleId?: number; stage?: ApplicationStage; narrowing?: Narrowing } = {},
  { now = new Date() }: { now?: Date } = {},
): Promise<ApplicantList> {
  const { roleId, stage, narrowing = NOT_NARROWED } = filter;
  const mayRead = await mayReadApplicants(actor);
  const [rows, roles] = await Promise.all([
    mayRead
      ? loadApplicants(actor.companyId, {
          roleId,
          words: narrowing.words.split(' ').filter(Boolean),
          limit: APPLICANTS_SHOWN,
          now,
        })
      : [],
    listCompanyRoles(actor),
  ]);
  // Answers belong to one role's questions, so they are compared only inside one role.
  const questions = mayRead && roleId ? await loadCompanyQuestions(actor.companyId, roleId) : [];
  const answers =
    questions.length > 0
      ? await loadAnswers(
          { companyId: actor.companyId },
          rows.map((row) => row.applicationId),
        )
      : new Map<number, never[]>();
  const people = rows.map((row) => ({
    ...toApplicant(row),
    isFound: row.isFound,
    answers: answers.get(row.applicationId) ?? [],
  }));
  const found = inOrder(
    people.filter(
      (person) =>
        person.isFound && fits(person, narrowing) && answersFit(person, questions, narrowing),
    ),
    narrowing.sort,
  ).map(({ isFound: _isFound, answers: _answers, ...person }) => person);
  const counts = emptyStageCounts();
  const counted = roleId ? roles.filter((role) => role.roleId === roleId) : roles;
  const everyone = counted.reduce((sum, role) => sum + role.total, 0);
  if (isNarrowed(narrowing)) {
    for (const person of found) counts[person.stage] += 1;
  } else {
    // From the roles: these are right also when there are more people than one list holds.
    for (const role of counted) {
      for (const each of Object.keys(counts) as ApplicationStage[]) {
        counts[each] += role.counts[each];
      }
    }
  }
  return {
    items: stage ? found.filter((person) => person.stage === stage) : found,
    counts,
    total: isNarrowed(narrowing) ? found.length : everyone,
    everyone,
    choices: choicesFor(people, questions),
    roles: roles
      .filter((role) => role.total > 0)
      .map(({ roleId, title, isOpen, total }) => ({ roleId, title, isOpen, total })),
  };
}

export interface Conversation {
  applicationId: number;
  candidateName: string;
  roleTitle: string;
  stage: ApplicationStage;
  /** Who wrote last, the beginning of it and when. Untrusted: show as text only. */
  lastSide: MessageSide;
  lastBody: string;
  lastAt: Date;
  /** Messages from the candidate nobody at the company has opened yet. */
  unread: number;
  /** The candidate wrote last, and nobody has answered or said it needs no answer. */
  needsAnswer: boolean;
}

/** The caller's company's threads with candidates, unread ones first. */
export async function listConversations(actor: HiringActor): Promise<Conversation[]> {
  if (!(await mayReadApplicants(actor))) return [];
  return loadCompanyThreads(actor.companyId, CONVERSATIONS_SHOWN);
}

/** For the badges in the navigation. Counts only, and none while the company is on hold. */
export async function countHiringWaiting(
  actor: HiringActor,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ applicants: number; messages: number }> {
  return countWaiting(actor.companyId, now);
}

export type AttentionItem = Need & {
  applicationId: number;
  candidateName: string;
  /** Their idea for the team, in one line. From the candidate: text only. */
  idea: string;
  roleId: number;
  roleTitle: string;
};

export interface HiringHome {
  /** The company's roles, open first, each with real counts by stage. */
  roles: CompanyRoleSummary[];
  /**
   * Everything that is the company's turn, in the order of `NEED_KINDS`. Newest first in each.
   */
  attention: AttentionItem[];
}

export async function getHiringHome(
  actor: HiringActor,
  { now = new Date() }: { now?: Date } = {},
): Promise<HiringHome> {
  const [roles, rows] = await Promise.all([
    listCompanyRoles(actor),
    loadApplicants(actor.companyId, { isWaiting: true, limit: APPLICANTS_SHOWN, now }),
  ]);
  const attention = rows
    .flatMap((row) =>
      needsWithTimes(row).map((need) => ({
        ...need,
        applicationId: row.applicationId,
        candidateName: row.candidateName,
        idea: ideaOf(row),
        roleId: row.roleId,
        roleTitle: row.roleTitle,
      })),
    )
    .sort(
      (a, b) =>
        NEED_KINDS.indexOf(a.kind) - NEED_KINDS.indexOf(b.kind) ||
        b.at.getTime() - a.at.getTime() ||
        b.applicationId - a.applicationId,
    );
  return { roles, attention };
}
