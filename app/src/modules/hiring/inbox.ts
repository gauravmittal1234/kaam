import type { HiringActor } from './access';
import type { SharedFacts } from '@/lib/shared-facts';
import { backgroundOf, type Background } from './background';
import {
  countApplicants,
  countWaiting,
  loadApplicantChoices,
  loadApplicants,
  loadCompanyThreads,
  readWorkedOf,
} from './application-queries';
import { loadCompanyQuestions } from './questions';
import { choicesFor, NOT_NARROWED, type NarrowChoices, type Narrowing } from './narrow';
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
  /** One page of them. */
  items: Applicant[];
  /** How many there are on every page together, in the chosen stage. */
  shown: number;
  page: number;
  pages: number;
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

interface ApplicantAsk {
  roleId?: number;
  stage?: ApplicationStage;
  narrowing?: Narrowing;
  /** From 1. One past the end is the last one. */
  page?: number;
}
const inTotal = (counts: Record<ApplicationStage, number>) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/** Counts by stage of who fits, and what it takes to read them. Nobody who may not be read. */
async function askFor(
  actor: HiringActor,
  { roleId, narrowing = NOT_NARROWED }: ApplicantAsk,
  now: Date,
) {
  const counts = emptyStageCounts();
  if (!(await mayReadApplicants(actor))) return { counts, questions: [], filter: null };
  await readWorkedOf(actor.companyId, now);
  // Answers belong to one role's questions, so they are compared only inside one role.
  const questions = roleId ? await loadCompanyQuestions(actor.companyId, roleId) : [];
  const filter = { roleId, narrowing, questions, now };
  for (const { stage, count } of await countApplicants(actor.companyId, filter)) {
    counts[stage] = count;
  }
  return { counts, questions, filter };
}

/** How many of them a search and filters find, in a stage or in all. */
export async function countApplicantsThat(
  actor: HiringActor,
  asked: ApplicantAsk,
  { now = new Date() }: { now?: Date } = {},
): Promise<number> {
  const { counts } = await askFor(actor, asked, now);
  return asked.stage ? counts[asked.stage] : inTotal(counts);
}

/** Everyone who applied to the caller's company, whoever needs something first, by the page. */
export async function listApplicants(
  actor: HiringActor,
  asked: ApplicantAsk = {},
  { now = new Date() }: { now?: Date } = {},
): Promise<ApplicantList> {
  const { roleId, stage } = asked;
  const { counts, questions, filter } = await askFor(actor, asked, now);
  const total = inTotal(counts);
  const shown = stage ? counts[stage] : total;
  const pages = Math.max(1, Math.ceil(shown / APPLICANTS_SHOWN));
  const page = Math.min(Math.max(1, asked.page ?? 1), pages);
  const [rows, offered, roles] = await Promise.all([
    filter
      ? loadApplicants(actor.companyId, {
          ...filter,
          stage,
          limit: APPLICANTS_SHOWN,
          offset: (page - 1) * APPLICANTS_SHOWN,
        })
      : [],
    filter ? loadApplicantChoices(actor.companyId, { roleId, now }) : { people: [], answers: [] },
    listCompanyRoles(actor),
  ]);
  return {
    items: rows.map(toApplicant),
    shown,
    page,
    pages,
    counts,
    total,
    everyone: offered.people.reduce((sum, { count }) => sum + count, 0),
    choices: choicesFor(offered.people, questions, offered.answers),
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
