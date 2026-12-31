/**
 * Roles: open positions read from companies' public job boards. Other modules import
 * from here only.
 */
import type { DbOrTx } from '@/lib/db';
import type { JobBoard } from '@/lib/job-boards';
import {
  loadAddedRoles,
  loadMatchableRoles,
  loadRole,
  loadPostingTexts,
  loadSharedRolesById,
  loadSyncRuns,
  loadSyncSummary,
} from './queries';
import type { MatchableRole, RoleDetail, SyncRun, SyncSummary } from './types';

export { chooseRoleIds, namesAbroad, type RoleWishes } from './choose';
export { abroadOf, type Abroad } from './abroad';
export { knownPlace, placeNamed, placesLike, tidyPlaces, type KnownPlace } from './place';
export { INDIA_CITIES, indiaCityOf, type PlacedLocation } from './location';
export { INDIA_FITS, type IndiaFit, type RoleProvider } from './schema';
export { importManualRoles, syncCompanyRoles } from './sync';
export {
  closeAddedRole,
  countAddedRoles,
  findAddedRole,
  findSharedRole,
  loadApplyPlaces as listApplyPlaces,
  lockCompanyRoles,
  type ApplyPlace,
} from './queries';
export { savePrivateRole } from './private';
export { matchableUnsaved } from './unsaved';
export { ROLISH_PROVIDER, getPostedRoleRef, savePostedRole, setPostedRoleOpen } from './posted';
export type { MatchableRole, RoleDetail, SyncResult, SyncRun, SyncSummary } from './types';

/** Job kinds. Handlers are registered in ./jobs.ts (and, for ROLES_CHANGED_JOB, by matching). */
export const SCHEDULE_SYNC_JOB = 'roles.schedule_sync';
export const SYNC_COMPANY_JOB = 'roles.sync_company';
/** Reading one company's board: a kind for each board system, so that each has its own lane. */
export const syncJobFor = (board: JobBoard): string => `${SYNC_COMPANY_JOB}.${board}`;
/** Looks whether a round of reading is over, and then tells matching once. */
export const ROUND_DONE_JOB = 'roles.round_done';
/** Enqueued when a sync changed something a candidate could notice. */
export const ROLES_CHANGED_JOB = 'roles.changed';

/**
 * One role with its places and any identical postings grouped under it. Null if unknown, and
 * for a private role unless `viewerUserId` says that the candidate who added it is asking.
 */
export async function getRole(
  id: number,
  viewerUserId: number | null = null,
): Promise<RoleDetail | null> {
  return loadRole(id, viewerUserId);
}

/** The jobs this candidate added themselves. Nobody else is ever matched to them. */
export async function listAddedRoles(userId: number, tx?: DbOrTx): Promise<MatchableRole[]> {
  return loadAddedRoles(userId, tx);
}

/** Open roles to score, one per group of identical postings, in id order after `afterId`. */
export async function listMatchableRoles(afterId: number, limit: number): Promise<MatchableRole[]> {
  return loadMatchableRoles(afterId, limit);
}

/** These open roles as matching reads them, wherever in the world the work is. */
export const listPostingTexts = loadPostingTexts;

export async function listSharedRolesById(
  ids: number[],
  options: { withPlacesAbroad?: boolean } = {},
): Promise<MatchableRole[]> {
  return loadSharedRolesById(ids, options);
}

export async function listSyncRuns(companyId: number): Promise<SyncRun[]> {
  return loadSyncRuns(companyId);
}

export async function getSyncSummary(): Promise<SyncSummary> {
  return loadSyncSummary();
}
