/**
 * Roles: open positions read from companies' public job boards. Other modules import
 * from here only.
 */
import { loadMatchableRoles, loadRole, loadSyncRuns, loadSyncSummary } from './queries';
import type { MatchableRole, RoleDetail, SyncRun, SyncSummary } from './types';

export { INDIA_CITIES, indiaCityOf, type PlacedLocation } from './location';
export { INDIA_FITS, type IndiaFit, type RoleProvider } from './schema';
export { importManualRoles, syncCompanyRoles } from './sync';
export { lockCompanyRoles } from './queries';
export { ROLISH_PROVIDER, getPostedRoleRef, savePostedRole, setPostedRoleOpen } from './posted';
export type { MatchableRole, RoleDetail, SyncResult, SyncRun, SyncSummary } from './types';

/** Job kinds. Handlers are registered in ./jobs.ts (and, for ROLES_CHANGED_JOB, by matching). */
export const SCHEDULE_SYNC_JOB = 'roles.schedule_sync';
export const SYNC_COMPANY_JOB = 'roles.sync_company';
/** Enqueued when a sync changed something a candidate could notice. */
export const ROLES_CHANGED_JOB = 'roles.changed';

/** One role with its places and any identical postings grouped under it. Null if unknown. */
export async function getRole(id: number): Promise<RoleDetail | null> {
  return loadRole(id);
}

/** Open roles to score, one per group of identical postings, in id order after `afterId`. */
export async function listMatchableRoles(afterId: number, limit: number): Promise<MatchableRole[]> {
  return loadMatchableRoles(afterId, limit);
}

export async function listSyncRuns(companyId: number): Promise<SyncRun[]> {
  return loadSyncRuns(companyId);
}

export async function getSyncSummary(): Promise<SyncSummary> {
  return loadSyncSummary();
}
