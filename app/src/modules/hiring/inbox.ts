import type { HiringActor } from './access';
import { countWaiting, loadApplicants, loadCompanyThreads } from './application-queries';
import { emptyStageCounts, APPLICANTS_SHOWN, CONVERSATIONS_SHOWN } from './types';
import { listCompanyRoles, type CompanyRoleSummary } from './roles';
import type { ApplicationSource, ApplicationStage, MessageSide } from './schema';
import { headlineOf } from './sent-text';
import { mayReadApplicants } from './standing';

/**
 * What waits for a company, across its roles: the home's list, everyone who applied, the
 * conversations and the badges. Every function takes the `HiringActor` the guard made and
 * reads that company's applications only. While the company is on hold or not reviewed yet
 * there is nothing here.
 */

/** Why an application needs the company, most pressing first. */
export type Need =
  | { kind: 'times_asked'; at: Date; /** Typed by the candidate: text only. */ note: string }
  | {
      kind: 'offer_accepted' | 'offer_declined' | 'unanswered_message' | 'new_application';
      at: Date;
    };

export interface Applicant {
  applicationId: number;
  candidateName: string;
  /** What they say they do, from the top of the resume they sent. */
  headline: string | null;
  roleId: number;
  roleTitle: string;
  stage: ApplicationStage;
  source: ApplicationSource;
  receivedAt: Date;
  needs: Need[];
}

export interface ApplicantList {
  items: Applicant[];
  /** By stage, for the chosen role or for all of them. Not narrowed by the chosen stage. */
  counts: Record<ApplicationStage, number>;
  total: number;
  /** The roles someone applied to, for the filter. */
  roles: { roleId: number; title: string; isOpen: boolean; total: number }[];
}

type Row = Awaited<ReturnType<typeof loadApplicants>>[number];

function needsOf(row: Row): Need[] {
  const needs: Need[] = [];
  if (row.timesAskedAt) {
    needs.push({ kind: 'times_asked', at: row.timesAskedAt, note: row.timesAskedNote ?? '' });
  }
  if (row.offerAnswer) {
    needs.push({
      kind: row.offerAnswer === 'accepted' ? 'offer_accepted' : 'offer_declined',
      at: row.offerAnsweredAt ?? row.receivedAt,
    });
  }
  if (row.unansweredAt) needs.push({ kind: 'unanswered_message', at: row.unansweredAt });
  if (row.stage === 'new') needs.push({ kind: 'new_application', at: row.receivedAt });
  return needs;
}

const toApplicant = (row: Row): Applicant => ({
  applicationId: row.applicationId,
  candidateName: row.candidateName,
  headline: headlineOf(row.resumeTop, row.candidateName),
  roleId: row.roleId,
  roleTitle: row.roleTitle,
  stage: row.stage,
  source: row.source,
  receivedAt: row.receivedAt,
  needs: needsOf(row),
});

/** Everyone who applied to the caller's company, whoever needs something first. */
export async function listApplicants(
  actor: HiringActor,
  filter: { roleId?: number; stage?: ApplicationStage } = {},
): Promise<ApplicantList> {
  const mayRead = await mayReadApplicants(actor);
  const [rows, roles] = await Promise.all([
    mayRead ? loadApplicants(actor.companyId, { ...filter, limit: APPLICANTS_SHOWN }) : [],
    listCompanyRoles(actor),
  ]);
  const counted = filter.roleId ? roles.filter((role) => role.roleId === filter.roleId) : roles;
  const counts = emptyStageCounts();
  for (const role of counted) {
    for (const stage of Object.keys(counts) as ApplicationStage[]) {
      counts[stage] += role.counts[stage];
    }
  }
  return {
    items: rows.map(toApplicant),
    counts,
    total: counted.reduce((sum, role) => sum + role.total, 0),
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
}

/** The caller's company's threads with candidates, unread ones first. */
export async function listConversations(actor: HiringActor): Promise<Conversation[]> {
  if (!(await mayReadApplicants(actor))) return [];
  return loadCompanyThreads(actor.companyId, CONVERSATIONS_SHOWN);
}

/** For the badges in the navigation. Counts only, and none while the company is on hold. */
export async function countHiringWaiting(
  actor: HiringActor,
): Promise<{ applicants: number; messages: number }> {
  return countWaiting(actor.companyId);
}

export type AttentionItem = Need & {
  applicationId: number;
  candidateName: string;
  roleId: number;
  roleTitle: string;
};

export interface HiringHome {
  /** The company's roles, open first, each with real counts by stage. */
  roles: CompanyRoleSummary[];
  /**
   * What waits for the company: other interview times asked for, answers to offers, threads
   * where the candidate wrote last, then applications nobody has moved yet. Newest first in each.
   */
  attention: AttentionItem[];
}

const ORDER: Need['kind'][] = [
  'times_asked',
  'offer_accepted',
  'offer_declined',
  'unanswered_message',
  'new_application',
];

export async function getHiringHome(actor: HiringActor): Promise<HiringHome> {
  const [roles, rows] = await Promise.all([
    listCompanyRoles(actor),
    loadApplicants(actor.companyId, { isWaiting: true, limit: APPLICANTS_SHOWN }),
  ]);
  const attention = rows
    .flatMap((row) =>
      needsOf(row).map((need) => ({
        ...need,
        applicationId: row.applicationId,
        candidateName: row.candidateName,
        roleId: row.roleId,
        roleTitle: row.roleTitle,
      })),
    )
    .sort(
      (a, b) =>
        ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
        b.at.getTime() - a.at.getTime() ||
        b.applicationId - a.applicationId,
    );
  return { roles, attention };
}
