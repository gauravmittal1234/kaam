import { notFound } from 'next/navigation';
import {
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CardSection,
  Field,
  SelectField,
} from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { isAppError } from '@/lib/errors';
import {
  getReportForStaff,
  REPORT_CATEGORY,
  TAKEDOWN_HOURS,
  TAKEDOWN_REASONS,
  type ReportCategory,
  type TakedownReason,
} from '@/modules/groups';
import { recordOpened } from '@/modules/staff';
import {
  acknowledgeReportAction,
  dismissReportAction,
  removeMemberAction,
  takeDownAction,
} from '../../../actions';
import { DecisionForm } from '../../../DecisionForm';
import { formatWhen, parsePageId } from '../../../format';
import { Clock, Facts, Quote } from '../../../parts';
import styles from '../../../staff.module.css';

const REASON_LABEL: Record<TakedownReason, string> = {
  court_order: 'A court order',
  government_order: 'A government order',
  child_safety: 'Child sexual abuse material',
  sexual_content: 'Nudity or sexual content',
  impersonation: 'Pretending to be someone else',
  unlawful_content: 'Something else against the law',
  personal_data: 'Personal details or a confidential document',
  terms: 'Against our own terms',
};
const OUTCOME: Record<string, string> = {
  no_action: 'Dismissed',
  content_removed: 'Taken down',
  member_removed: 'Member removed',
  group_closed: 'Group closed',
};

function ReasonFields() {
  return (
    <>
      <SelectField label="Reason" name="reasonCode" defaultValue="" required>
        <option value="" disabled>
          Choose a reason
        </option>
        {TAKEDOWN_REASONS.map((code) => (
          <option key={code} value={code}>
            {REASON_LABEL[code]} ({TAKEDOWN_HOURS[code]} h allowed)
          </option>
        ))}
      </SelectField>
      <Field
        label="Reference (optional)"
        name="reference"
        maxLength={200}
        autoComplete="off"
        hint="An order’s number, for example. No names."
      />
    </>
  );
}

export default async function StaffGroupReportPage({
  params,
}: PageProps<'/staff/groups/[reportId]'>) {
  const staff = await requireStaff();
  const id = parsePageId((await params).reportId);
  if (id === null) notFound();
  const now = new Date();
  const report = await getReportForStaff(id, { now }).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'not_found') notFound();
    throw error;
  });
  // These are private words: who read them is on the record.
  await recordOpened(staff, { action: 'group_report.open', type: 'group_report', id });
  const about = `report ${id}`;
  const isMember = report.targetKind === 'member';
  return (
    <Card>
      <CardHeader
        level={1}
        title={`Report ${id}`}
        subtitle={REPORT_CATEGORY[report.category as ReportCategory]?.label}
        actions={
          <ButtonLink href="/staff/groups" size="sm" variant="quiet" prefetch={false}>
            All reports
          </ButtonLink>
        }
      />
      <CardBody className={styles.page}>
        <div className={styles.title}>
          {report.needsDecision ? (
            <Clock label="Decide" dueAt={report.dueAt} now={now} />
          ) : (
            <Badge tone="green">
              {report.outcome ? OUTCOME[report.outcome] : 'Decided by the group'}
            </Badge>
          )}
          {report.acknowledgedAt ? (
            <Badge tone="green">Acknowledged {formatWhen(report.acknowledgedAt)}</Badge>
          ) : (
            <Clock label="Acknowledge" dueAt={report.ackDueAt} now={now} />
          )}
        </div>
        <Facts>
          <span>
            About a {report.targetKind} {isMember ? 'called' : 'by'} {report.subjectName}
          </span>
          <span>In the group {report.groupName}</span>
          <span>Made {formatWhen(report.createdAt)}</span>
          <span>Other reports about this person: {report.otherReports}</span>
          {report.isContentGone ? <span>Already gone from the group</span> : null}
        </Facts>
        {isMember ? null : (
          <section aria-label="Reported words" data-testid="reported-words">
            <p className="xs mute">The {report.targetKind}, as it was when it was reported</p>
            <Quote>{report.reportedText ?? 'No longer kept.'}</Quote>
          </section>
        )}
        {report.details ? (
          <section aria-label="What the reporter wrote">
            <p className="xs mute">What the person who reported wrote</p>
            <Quote>{report.details}</Quote>
          </section>
        ) : null}
      </CardBody>
      <CardSection>
        <div className={styles.actions}>
          {report.acknowledgedAt ? null : (
            <DecisionForm
              action={acknowledgeReportAction}
              values={{ reportId: id }}
              submit="Acknowledge"
              about={about}
            />
          )}
          {report.needsDecision ? (
            <>
              {isMember ? (
                <DecisionForm
                  action={removeMemberAction}
                  values={{ reportId: id }}
                  submit="Yes, remove them"
                  confirm={{
                    open: 'Remove the member…',
                    text: `${report.subjectName} leaves the group at once and cannot come back.`,
                  }}
                  about={about}
                >
                  <ReasonFields />
                </DecisionForm>
              ) : (
                <DecisionForm
                  action={takeDownAction}
                  values={{ reportId: id, what: 'content' }}
                  submit="Yes, take it down"
                  confirm={{
                    open: `Take down the ${report.targetKind}…`,
                    text: 'It leaves the group at once and cannot be put back. The text is kept out of sight for 180 days.',
                  }}
                  about={about}
                >
                  <ReasonFields />
                </DecisionForm>
              )}
              <DecisionForm
                action={takeDownAction}
                values={{ reportId: id, what: 'group' }}
                submit="Yes, close the whole group"
                confirm={{
                  open: 'Close the whole group…',
                  text: `Every post in ${report.groupName} goes, for every member, and the group cannot be opened again.`,
                }}
                about={about}
              >
                <ReasonFields />
              </DecisionForm>
              <DecisionForm
                action={dismissReportAction}
                values={{ reportId: id }}
                submit="Yes, dismiss it"
                confirm={{
                  open: 'Dismiss…',
                  text: 'Nothing is removed and the report is closed for Rolish.',
                }}
                about={about}
              />
            </>
          ) : null}
        </div>
      </CardSection>
    </Card>
  );
}
