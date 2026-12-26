import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { NoticeInDoubt } from '@/ports/notify';
import { getPorts } from '@/ports/registry';
import type { StaffQueue } from '@/modules/staff';
import { listReportQueue, staffLabel } from './safety';
import {
  claimAcknowledgement,
  loadReporterEmail,
  loadReportForStaff,
  releaseAcknowledgement,
  type StaffReportRow,
} from './safety-queries';

/**
 * What the staff desk reads about groups, next to the platform's decisions in `safety.ts`.
 * These take no user: whoever calls them has checked that the person is staff.
 */

/** Shared with the alerts: every report with the clocks still running on it. */
export const groupReportsQueue: StaffQueue = {
  key: 'group_reports',
  label: 'Group reports',
  quietMinutes: 30,
  async load(now) {
    const reports = await listReportQueue({ now, limit: 500 });
    return reports.map((report) => ({
      id: report.reportId,
      clocks: [
        ...(report.acknowledgedAt
          ? []
          : [
              {
                name: 'acknowledge' as const,
                startedAt: report.createdAt,
                dueAt: report.ackDueAt,
              },
            ]),
        ...(report.needsDecision
          ? [{ name: 'decision' as const, startedAt: report.createdAt, dueAt: report.dueAt }]
          : []),
      ],
    }));
  },
};

/**
 * One report with the reported words, as they were when it was made. Who reported is never
 * read. The words are untrusted: show them escaped.
 */
export async function getReportForStaff(
  reportId: number,
  options: { now?: Date } = {},
): Promise<StaffReportRow> {
  const report = await loadReportForStaff(reportId, options.now ?? new Date());
  if (!report) throw errors.notFound('That report was not found.');
  return report;
}

/**
 * Tell the person who reported that Rolish has it, at most once. The report is marked as
 * acknowledged first, so that nobody else sends the same message. The time limit is for
 * telling them: when the message certainly did not go out, the mark is taken back. When
 * nobody can say, it stays, and the error says so. `isSent` is false when it was done before.
 */
export async function sendReportReceipt(
  reportId: number,
  staff: string,
  options: { now?: Date } = {},
): Promise<{ isSent: boolean }> {
  const email = await loadReporterEmail(reportId);
  if (email === null) throw errors.notFound('That report was not found.');
  const claim = { by: staffLabel(staff), at: options.now ?? new Date() };
  if (!(await claimAcknowledgement(reportId, claim))) return { isSent: false };
  const { appName } = getConfig();
  try {
    await getPorts().notify.send({
      channel: 'email',
      to: email,
      subject: `${appName}: we have your report ${reportId}`,
      body: [
        `Thank you. We have received the report you made in a group on ${appName}. Its number is ${reportId}.`,
        'A person will look at it and decide. The person you reported is not told who reported them.',
      ].join('\n\n'),
    });
  } catch (error) {
    getLogger().error('groups.receipt_failed', { reportId, err: error });
    if (error instanceof NoticeInDoubt) {
      throw errors.conflict(
        'The message to the person who reported may not have arrived: the mail service did not answer. It is not sent again, so that nobody gets it twice.',
      );
    }
    await releaseAcknowledgement(reportId, claim);
    throw error;
  }
  return { isSent: true };
}
