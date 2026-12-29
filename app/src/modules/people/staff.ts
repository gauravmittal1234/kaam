import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { companies, roles } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import type { StaffQueue } from '@/modules/staff';
import { peopleInvitations } from './schema';

/**
 * Reported invitations, for the staff desk. The company, the role and the words the team wrote;
 * never who reported it. These take no user: whoever calls them has checked that it is staff.
 */

const HOUR_MS = 60 * 60 * 1000;
const DECIDE_WITHIN_MS = 72 * HOUR_MS;

export async function listInvitationReports() {
  return getDb()
    .select({
      invitationId: peopleInvitations.id,
      companyId: peopleInvitations.companyId,
      companyName: companies.name,
      roleTitle: roles.title,
      note: peopleInvitations.note,
      reason: peopleInvitations.reportReason,
      reportedAt: peopleInvitations.reportedAt,
    })
    .from(peopleInvitations)
    .innerJoin(companies, eq(companies.id, peopleInvitations.companyId))
    .innerJoin(roles, eq(roles.id, peopleInvitations.roleId))
    .where(and(isNotNull(peopleInvitations.reportedAt), isNull(peopleInvitations.reportSettledAt)))
    .orderBy(asc(peopleInvitations.reportedAt))
    .limit(200);
}

export async function settleInvitationReport(
  invitationId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const done = await getDb()
    .update(peopleInvitations)
    .set({ reportSettledAt: now, updatedAt: now })
    .where(
      and(
        eq(peopleInvitations.id, invitationId),
        isNotNull(peopleInvitations.reportedAt),
        isNull(peopleInvitations.reportSettledAt),
      ),
    )
    .returning({ id: peopleInvitations.id });
  if (done.length === 0) throw errors.notFound('That report was not found, or it is settled.');
}

export const invitationReportsQueue: StaffQueue = {
  key: 'invitation_reports',
  label: 'Reported invitations',
  quietMinutes: 30,
  async load() {
    return (await listInvitationReports()).map((report) => {
      const startedAt = report.reportedAt as Date;
      return {
        id: report.invitationId,
        since: startedAt,
        clocks: [
          {
            name: 'decision' as const,
            startedAt,
            dueAt: new Date(startedAt.getTime() + DECIDE_WITHIN_MS),
          },
        ],
      };
    });
  },
};
