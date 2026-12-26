import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { getPorts } from '@/ports/registry';
import type { StaffQueue } from '@/modules/staff';
import { acknowledgeReport, listReportQueue } from './safety';
import { loadReportForStaff, loadReporterToTell, type StaffReportRow } from './safety-queries';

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
 * Tell the person who reported that Rolish has it, then record that. The time limit is for
 * telling them, so a message that could not be sent leaves the report unacknowledged.
 */
export async function sendReportReceipt(
  reportId: number,
  staff: string,
  options: { now?: Date } = {},
): Promise<void> {
  const reporter = await loadReporterToTell(reportId);
  if (!reporter) throw errors.notFound('That report was not found.');
  if (reporter.isAcknowledged) return;
  const { appName } = getConfig();
  await getPorts().notify.send({
    channel: 'email',
    to: reporter.email,
    subject: `${appName}: we have your report ${reportId}`,
    body: [
      `Thank you. We have received the report you made in a group on ${appName}. Its number is ${reportId}.`,
      'A person will look at it and decide. The person you reported is not told who reported them.',
    ].join('\n\n'),
  });
  await acknowledgeReport(reportId, staff, options);
}
