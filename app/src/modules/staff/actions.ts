import type { StaffMember } from '@/lib/auth/staff';
import { assertPlainDetail } from '@/lib/audit';
import { isAppError } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import {
  finishAction,
  insertAction,
  insertOpened,
  loadActions,
  loadActors,
  loadDailySpend,
  loadInsiders,
  type FoundInsider,
  type StaffActionRow,
} from './queries';

export type { FoundInsider, StaffActionRow } from './queries';

export interface StaffActionEntry {
  /** Dotted, e.g. "company.approve". */
  action: string;
  subjectType?: string;
  subjectId?: number;
  /** Choices such as a reason code or an amount. Never a name, an address or reported words. */
  detail?: Record<string, string | number | boolean | null>;
}

/**
 * Do something as staff, on the record. The row is written first and closed afterwards:
 * no action can happen without one, and one that crashed half way stays "started".
 */
export async function runStaffAction<T>(
  staff: StaffMember,
  { action, subjectType, subjectId, detail = {} }: StaffActionEntry,
  work: () => Promise<T>,
): Promise<T> {
  assertPlainDetail(detail);
  const id = await insertAction({
    staffMemberId: staff.id,
    action,
    subjectType: subjectType ?? null,
    subjectId: subjectId ?? null,
    detail,
  });
  let result: T;
  try {
    result = await work();
  } catch (error) {
    const isRefused = isAppError(error) && error.code !== 'internal';
    await finishAction(id, isRefused ? 'refused' : 'failed').catch(() => undefined);
    throw error;
  }
  // The work is done whatever happens to this line: do not report it as failed.
  await finishAction(id, 'done').catch((error: unknown) =>
    getLogger().error('staff.action_not_closed', { id, err: error }),
  );
  return result;
}

/**
 * Staff read something private: one record, or a whole list when there is no `id`. Once an
 * hour per person and record is enough to know it.
 */
export async function recordOpened(
  staff: StaffMember,
  opened: { action: string; type?: string; id?: number },
): Promise<void> {
  await insertOpened(staff.id, opened);
}

export async function listStaffActions(
  options: {
    limit?: number;
    beforeId?: number;
    action?: string;
    areas?: string[];
    staffMemberId?: number;
    subject?: { type: string; id: number };
  } = {},
): Promise<StaffActionRow[]> {
  return loadActions({
    limit: Math.min(options.limit ?? 50, 200),
    beforeId: options.beforeId ?? null,
    action: options.action ?? null,
    areas: options.areas ?? null,
    staffMemberId: options.staffMemberId ?? null,
    subject: options.subject ?? null,
  });
}

/** Everybody with something on the record. */
export async function listStaffActors(): Promise<{ id: number; name: string }[]> {
  return loadActors();
}

/** What paid AI cost each day, up to today in India, in dollars. Oldest first. */
export async function listDailySpend(now: Date, days = 14) {
  return loadDailySpend(indiaDate(now), days);
}

/**
 * Insiders by a part of their company's name: a person's name has no place in an address.
 * Without one: those who are suspended now.
 */
export async function findInsiders(company = ''): Promise<FoundInsider[]> {
  const wanted = company.trim().slice(0, 120);
  return loadInsiders(wanted ? `%${wanted.replace(/[\\%_]/g, '\\$&')}%` : null);
}
