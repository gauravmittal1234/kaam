import { descriptionBlocks } from '@/lib/description-blocks';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  DotLine,
  EmptyState,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { engagementText, PAY_PERIODS_FOR, type PostedPayPeriod } from '@/lib/engagement';
import { APPLICATION_STAGES } from '../constants';
import { formatDay, formatDayTime, plural, publishedPay } from '../format';
import type { Applicant, AttentionItem, HiringHome } from '../inbox';
import type { CompanyRoleDetail, CompanyRoleSummary } from '../roles';
import { APPLICANTS_SHOWN, STAGE_LABEL, WORK_MODE_LABEL } from '../types';
import type { HiringAccount, TeamMember } from '../verify';
import { ApplicantRow, When } from './ApplicantViews';
import { NEED } from './needs';
import styles from './company.module.css';
import { LeaveButton, RoleOpenButton, VerifyForm } from './HiringControls';
import { OnlyNewest } from './parts';
import { RoleForm } from './RoleForm';

// --- shared pieces ---------------------------------------------------------------

/** Steps to follow in order: the ones behind, the one to do now with its button, the rest. */
function Steps({
  steps,
  current,
}: {
  steps: { title: string; text: string; action?: ReactNode }[];
  current: number;
}) {
  return (
    <ol className={styles.setup}>
      {steps.map((step, index) => (
        <li
          key={step.title}
          aria-current={index === current ? 'step' : undefined}
          data-done={index < current || undefined}
        >
          <span className={styles.number}>
            {index < current ? <Icon name="check" size="sm" /> : index + 1}
          </span>
          <div>
            <h2>{step.title}</h2>
            <p>{step.text}</p>
            {index === current ? step.action : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Shown on every hiring screen until the person's work email is checked. */
export function VerifyFirst({ title }: { title: string }) {
  return (
    <Frame kind="single">
      <PageHeader title={title} subtitle="Two steps before candidates can reach you here." />
      <Card>
        <Steps
          current={0}
          steps={[
            {
              title: 'Check your work email first',
              text: 'It shows that you work at the company. We email a one-time code to your address at the company’s own domain.',
              action: (
                <ButtonLink href="/hiring/verify" variant="primary">
                  Check my work email
                </ButtonLink>
              ),
            },
            {
              title: 'Post a role',
              text: 'It is matched to candidates like any other open role.',
            },
            {
              title: 'Read who applies',
              text: 'Each applicant arrives with a pitch, a case study and a resume written for your role.',
            },
          ]}
        />
      </Card>
    </Frame>
  );
}

/** Shown on every hiring screen with company data while Rolish has the company on hold. */
export function CompanyOnHold({ title, isDeclined }: { title: string; isDeclined: boolean }) {
  return (
    <Frame kind="single">
      <PageHeader title={title} />
      <Card data-testid="company-on-hold">
        <EmptyState
          title={isDeclined ? 'We did not accept your company' : 'Your company is on hold'}
          tall
          icon="shield"
          action={<ButtonLink href="/hiring/team">Open the Team page</ButtonLink>}
        >
          {isDeclined
            ? 'Rolish looked at your company and did not accept it. You cannot see applications, write to candidates or post roles, and your open roles are closed. If you work somewhere else, leave this company on the Team page and check your address there.'
            : 'Rolish is checking your company’s details. For now you cannot see applications, write to candidates or post roles. Nothing has been deleted.'}
        </EmptyState>
      </Card>
    </Frame>
  );
}

/** Applications of one role by stage. A stage with someone in it opens the people. */
function StageCounts({ role }: { role: CompanyRoleSummary }) {
  return (
    <ul className={styles.counts} aria-label={`Applications for ${role.title} by stage`}>
      {APPLICATION_STAGES.filter((stage) => role.counts[stage] > 0).map((stage) => {
        const count = role.counts[stage];
        const inside = (
          <>
            <strong>{count.toLocaleString('en-IN')}</strong>
            <span>{STAGE_LABEL[stage]}</span>
          </>
        );
        return (
          <li key={stage} data-testid={`count-${stage}`} data-new={stage === 'new' || undefined}>
            <Link href={`/hiring/applicants?role=${role.roleId}&stage=${stage}`}>{inside}</Link>
          </li>
        );
      })}
    </ul>
  );
}

const SOURCE_TEXT = {
  kaam: 'Posted on Rolish',
  feed: 'From your public job board',
  sample: 'Sample data',
} as const;

function RoleRow({ role }: { role: CompanyRoleSummary }) {
  return (
    <li data-testid="role-row" data-empty={role.total === 0 || undefined}>
      <div className={styles.rowMain}>
        <h3>
          <Link href={`/hiring/roles/${role.roleId}`}>{role.title}</Link>
        </h3>
        <DotLine
          className={styles.quiet}
          items={[
            role.places.join(', ') || null,
            SOURCE_TEXT[role.source],
            role.isOpen ? null : `Closed. Listed ${formatDay(role.listedAt)}`,
          ]}
        />
      </div>
      <p className={styles.howMany}>
        {role.total > 0
          ? plural(role.total, 'applicant')
          : role.isOpen
            ? 'No applicants yet'
            : 'No applicants'}
      </p>
      {role.total > 0 ? <StageCounts role={role} /> : null}
    </li>
  );
}

/** The roles someone has applied to come first. Within each part the order stays. */
const withPeopleFirst = (roles: CompanyRoleSummary[]) =>
  [...roles].sort((a, b) => Number(b.total > 0) - Number(a.total > 0));

function RoleRows({ roles, testId }: { roles: CompanyRoleSummary[]; testId?: string }) {
  return (
    <ul className={styles.roleRows} data-testid={testId}>
      {roles.map((role) => (
        <RoleRow key={role.roleId} role={role} />
      ))}
    </ul>
  );
}

/** How a company's review works, wherever it matters. No time is promised: none is agreed. */
const WHILE_WAITING =
  'Someone at Rolish looks at every company added here. Until they have, candidates see your roles marked “Not reviewed by Rolish”, nobody can apply through Rolish and no pitches arrive. We email you when it is decided, at the address you sign in with.';

/** Everyone who applied, by where they stand. Each stage with someone in it opens the people. */
function Pipeline({ roles }: { roles: CompanyRoleSummary[] }) {
  const total = roles.reduce((sum, role) => sum + role.total, 0);
  if (total === 0) return null;
  const stages = APPLICATION_STAGES.map((stage) => ({
    stage,
    count: roles.reduce((sum, role) => sum + role.counts[stage], 0),
  }));
  const most = Math.max(...stages.map((item) => item.count));
  return (
    <Card data-testid="home-pipeline">
      <CardHeader
        title="Applicants by stage"
        subtitle={`${plural(total, 'application')} so far, across your roles.`}
      />
      <ul className={styles.pipeline}>
        {stages.map(({ stage, count }) => {
          const inside = (
            <>
              <span>{STAGE_LABEL[stage]}</span>
              <b>{count.toLocaleString('en-IN')}</b>
              <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
                <rect width={(100 * count) / most} height="4" />
              </svg>
            </>
          );
          return (
            <li key={stage} data-stage={stage}>
              {count > 0 ? (
                <Link href={`/hiring/applicants?stage=${stage}`}>{inside}</Link>
              ) : (
                <span className={styles.nobody}>{inside}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// --- hiring home -----------------------------------------------------------------

const STEPS_SHOWN = 6;
const ROLES_SHOWN = 6;

export function HiringHomeView({
  account,
  home,
  aside,
  logo,
}: {
  account: HiringAccount;
  home: HiringHome;
  /** Cards for the side from other modules: coming interviews. */
  aside?: ReactNode;
  logo?: string | null;
}) {
  const { company } = account;
  const open = home.roles.filter((role) => role.isOpen);
  const hasSteps = home.attention.length > 0 || account.recheck?.isDueSoon;
  return (
    <Frame
      kind="rail"
      right={
        <>
          {aside}
          <Pipeline roles={home.roles} />
          {company ? (
            <Card>
              <div className={styles.company}>
                <CompanyMark name={company.name} size="lg" logo={logo} />
                <div>
                  <p>{company.name}</p>
                  {company.domain ? <p className={styles.quiet}>{company.domain}</p> : null}
                </div>
              </div>
              <ul className={styles.sideLinks}>
                <li>
                  <Link href="/hiring/verify">
                    <Icon name="shield" size="sm" />
                    {company.isReviewed ? 'Reviewed by Rolish' : 'Not reviewed yet'}
                  </Link>
                </li>
                <li>
                  <Link href="/hiring/team">
                    <Icon name="people" size="sm" />
                    Your team
                  </Link>
                </li>
              </ul>
            </Card>
          ) : null}
        </>
      }
    >
      <PageHeader
        title={company?.name ?? 'Hiring'}
        actions={
          home.roles.length > 0 ? (
            <ButtonLink href="/hiring/roles/new" variant={hasSteps ? 'outline' : 'primary'}>
              <Icon name="plus" size="sm" />
              Post a role
            </ButtonLink>
          ) : undefined
        }
      />
      <NextForYou account={account} items={home.attention} openRoles={open.length} />
      {home.roles.length === 0 ? (
        <Card data-testid="home-roles">
          <Steps
            current={1}
            steps={[
              {
                title: 'Work email checked',
                text: `You can act for ${company?.name ?? 'your company'}.`,
              },
              {
                title: 'Post a role',
                text: 'It is matched to candidates like any other open role.',
                action: (
                  <ButtonLink href="/hiring/roles/new" variant="primary">
                    Post a role
                  </ButtonLink>
                ),
              },
              {
                title: 'Read who applies',
                text: 'Each applicant arrives with a pitch, a case study and a resume written for your role.',
              },
            ]}
          />
        </Card>
      ) : (
        <Card data-testid="home-roles">
          <CardHeader
            title="Open roles"
            actions={
              <ButtonLink href="/hiring/roles" variant="ghost" size="sm">
                All {plural(home.roles.length, 'role')}
              </ButtonLink>
            }
          />
          {open.length === 0 ? (
            <EmptyState art="hiring" icon="briefcase" title="No role is open" headingLevel={3}>
              Post a new one, or reopen one that was closed.
            </EmptyState>
          ) : (
            <RoleRows roles={withPeopleFirst(open).slice(0, ROLES_SHOWN)} />
          )}
        </Card>
      )}
    </Frame>
  );
}

/** Everything that waits for the team, most pressing first. The first button is the solid one. */
function NextForYou({
  account,
  items,
  openRoles,
}: {
  account: HiringAccount;
  items: AttentionItem[];
  openRoles: number;
}) {
  const { company, recheck } = account;
  const isWaiting = company !== null && !company.isReviewed;
  const isDue = company !== null && recheck?.isDueSoon === true;
  if (items.length === 0 && !isWaiting && !isDue && openRoles === 0) return null;
  const row = (item: AttentionItem, isFirst: boolean) => (
    <li
      key={`${item.kind}-${item.applicationId}`}
      data-testid="attention-item"
      data-urgent={item.kind !== 'new_application' || undefined}
    >
      <span className={styles.stepPerson}>
        <Avatar name={item.candidateName} size="lg" />
        <span className={styles.stepKind}>
          <Icon name={NEED[item.kind].icon} size="sm" />
        </span>
      </span>
      <div>
        <p className={styles.stepTitle}>{item.candidateName}</p>
        <p>{NEED[item.kind].title}</p>
        {item.kind === 'times_asked' && item.note ? (
          <p className={styles.said}>“{item.note}”</p>
        ) : null}
        {item.kind === 'new_application' ? <p className={styles.said}>{item.idea}</p> : null}
        <DotLine
          className={styles.quiet}
          items={[item.roleTitle, <When key="day" at={item.at} text={formatDayTime(item.at)} />]}
        />
      </div>
      <ButtonLink
        href={NEED[item.kind].href(item.applicationId)}
        size="sm"
        variant={isFirst ? 'primary' : 'outline'}
      >
        {NEED[item.kind].action}
        <span className="visually-hidden">: {item.candidateName}</span>
      </ButtonLink>
    </li>
  );
  const more = items.slice(STEPS_SHOWN);
  return (
    <Card data-testid="needs-attention">
      <CardHeader title="Next for you" />
      {items.length === 0 && !isWaiting && !isDue ? (
        <p className={styles.allDone}>
          <Icon name="check" size="sm" />
          Nothing is waiting. New applicants, messages and answers appear here.
        </p>
      ) : (
        <ul className={styles.steps}>
          {isDue && recheck ? (
            <li data-urgent data-testid="recheck-due">
              <span className={styles.stepIcon}>
                <Icon name="shield" />
              </span>
              <div>
                <p className={styles.stepTitle}>
                  Check your work email again by {formatDay(recheck.by)}
                </p>
                <p className={styles.quiet}>
                  After that you stop acting for {company?.name} until you do.
                </p>
              </div>
              <ButtonLink href="/hiring/verify" size="sm" variant="primary">
                Check it now
              </ButtonLink>
            </li>
          ) : null}
          {items.slice(0, STEPS_SHOWN).map((item, index) => row(item, index === 0 && !isDue))}
          {isWaiting ? (
            <li data-testid="waiting-for-review">
              <span className={styles.stepIcon}>
                <Icon name="clock" />
              </span>
              <div>
                <p className={styles.stepTitle}>
                  {openRoles > 0
                    ? `${plural(openRoles, 'open role')} waiting for review by Rolish`
                    : 'Your company is waiting for review by Rolish'}
                </p>
                <p className={styles.quiet}>{WHILE_WAITING} You have nothing to do for this.</p>
              </div>
            </li>
          ) : null}
        </ul>
      )}
      {more.length > 0 ? (
        <details className={styles.more}>
          <summary>
            Show {more.length} more
            <Icon name="down" size="sm" />
          </summary>
          <ul className={styles.steps}>{more.map((item) => row(item, false))}</ul>
        </details>
      ) : null}
    </Card>
  );
}

// --- work email --------------------------------------------------------------------

const HELD_TEXT = {
  waiting: (name: string, domain: string) =>
    `Your address at ${domain} is confirmed. A company called ${name} is already on Rolish, so a person at Rolish has to look at whether yours is the same one. Until then you cannot act for it. We email you when it is decided, at the address you sign in with.`,
  attached: (name: string, domain: string) =>
    `Rolish has confirmed that ${domain} belongs to ${name}. Check your work email there once more to start.`,
  created: (name: string, domain: string) =>
    `Rolish has added ${name} for ${domain}. Check your work email there once more to start.`,
  refused: (name: string, domain: string) =>
    `Rolish did not accept ${domain} as a company called ${name}. If you work somewhere else, use your address there.`,
} as const;

export function VerifyView({ account }: { account: HiringAccount }) {
  const { company, held, recheck } = account;
  return (
    <Frame kind="single">
      <PageHeader
        title="Your work email"
        subtitle={
          company
            ? undefined
            : 'We send a one-time code to it, to check that you work at the company. Then you can post a role.'
        }
      />
      <Stack>
        {held ? (
          <p
            className={styles.notice}
            data-tone={held.status === 'waiting' || held.status === 'refused' ? 'needs' : 'good'}
            role="status"
            data-testid="company-held"
          >
            <Icon name={held.status === 'waiting' ? 'clock' : 'info'} size="sm" />
            <span>{HELD_TEXT[held.status](held.name, held.domain)}</span>
          </p>
        ) : null}
        {company && recheck?.isDueSoon ? (
          <Card data-testid="recheck">
            <CardHeader
              title={`Check it again by ${formatDay(recheck.by)}`}
              subtitle="We ask every so often, so people who have left a company do not keep its candidates."
            />
            <VerifyForm
              displayName={account.displayName ?? ''}
              jobTitle={account.jobTitle ?? ''}
              pendingEmail={account.pending?.email ?? null}
              email={account.workEmail ?? undefined}
            />
          </Card>
        ) : null}
        {company ? (
          <Card data-testid="verified-summary">
            <div className={styles.verified}>
              <Icon name="check" />
              <div>
                <h2>{account.workEmail}</h2>
                <p className={styles.quiet}>
                  Checked{account.verifiedAt ? ` on ${formatDay(account.verifiedAt)}` : ''}. You can
                  act for {company.name}.
                </p>
              </div>
            </div>
            <dl className={styles.facts}>
              <dt>Name</dt>
              <dd>{account.displayName ?? 'Not given'}</dd>
              <dt>Job title</dt>
              <dd>{account.jobTitle ?? 'Not given'}</dd>
              <dt>Company</dt>
              <dd>
                {company.name}
                {company.domain ? ` (${company.domain})` : ''}
              </dd>
              <dt>Company status</dt>
              <dd>
                {company.isDeclined
                  ? 'Not accepted by Rolish'
                  : company.isOnHold
                    ? 'On hold while Rolish checks your company’s details.'
                    : company.isReviewed
                      ? 'Reviewed by Rolish'
                      : `Not reviewed yet. ${WHILE_WAITING}`}
              </dd>
              {recheck && !recheck.isDueSoon ? (
                <>
                  <dt>Check again by</dt>
                  <dd>{formatDay(recheck.by)}</dd>
                </>
              ) : null}
            </dl>
          </Card>
        ) : (
          <Card>
            <VerifyForm
              displayName={account.displayName ?? ''}
              jobTitle={account.jobTitle ?? ''}
              pendingEmail={account.pending?.email ?? null}
            />
          </Card>
        )}
        {company ? null : (
          <p className={styles.quiet}>
            “Verified” on Rolish means only this: the address was checked. You then see applications
            for that company and no other.
          </p>
        )}
      </Stack>
    </Frame>
  );
}

// --- roles ---------------------------------------------------------------------------

export function RolesView({ roles }: { roles: CompanyRoleSummary[] }) {
  const open = roles.filter((role) => role.isOpen);
  const closed = roles.filter((role) => !role.isOpen);
  return (
    <Stack>
      <PageHeader
        title="Roles"
        actions={
          roles.length > 0 ? (
            <ButtonLink href="/hiring/roles/new" variant="primary">
              <Icon name="plus" size="sm" />
              Post a role
            </ButtonLink>
          ) : undefined
        }
      />
      {roles.length === 0 ? (
        <Card>
          <EmptyState
            art="hiring"
            icon="briefcase"
            title="No roles yet"
            tall
            action={
              <ButtonLink href="/hiring/roles/new" variant="primary">
                Post a role
              </ButtonLink>
            }
          >
            Post one and it is matched to candidates like any other open role.
          </EmptyState>
        </Card>
      ) : (
        <div className={styles.lists} data-testid="roles-list">
          <Card>
            <CardHeader title={`Open (${open.length.toLocaleString('en-IN')})`} />
            {open.length === 0 ? (
              <p className={styles.pad}>No role is open.</p>
            ) : (
              <RoleRows roles={withPeopleFirst(open)} />
            )}
          </Card>
          {closed.length > 0 ? (
            <Card>
              <CardHeader title={`Closed (${closed.length.toLocaleString('en-IN')})`} />
              <RoleRows roles={closed} />
            </Card>
          ) : null}
        </div>
      )}
    </Stack>
  );
}

export function RoleFormView({
  role,
  company,
  logo,
  isFirst = false,
}: {
  role?: CompanyRoleDetail;
  /** Whose role it is, and whether Rolish has reviewed them. */
  company: { name: string; isReviewed: boolean };
  logo?: string | null;
  /** Nobody at the company has posted here yet. */
  isFirst?: boolean;
}) {
  const posted = role?.posted;
  return (
    <Stack>
      <PageHeader
        back={
          role
            ? { href: `/hiring/roles/${role.roleId}`, label: role.title }
            : { href: '/hiring/roles', label: 'Roles' }
        }
        title={role ? 'Edit role' : 'Post a role'}
        subtitle={
          role
            ? 'Candidates see the change at once.'
            : isFirst
              ? `Your work email is checked. This is the first role ${company.name} posts here.`
              : 'Candidates it fits see it in their jobs, marked as posted on Rolish.'
        }
      />
      {!role && !company.isReviewed ? (
        <p className={styles.notice}>
          <Icon name="clock" size="sm" />
          <span>You can post now. {WHILE_WAITING}</span>
        </p>
      ) : null}
      <RoleForm
        company={company}
        logo={logo}
        roleId={role?.roleId}
        initial={
          role && posted
            ? {
                title: role.title,
                workMode: posted.workMode,
                location: posted.location,
                description: posted.description,
                skills: posted.skills,
                experienceMinYears: posted.experienceMinYears,
                experienceMaxYears: posted.experienceMaxYears,
                // A role posted before this was asked: full time by the year, as the form then said.
                engagement: role.engagement ?? 'full_time',
                contractMonths: role.contractMonths,
                payPeriod: (role.pay?.interval ??
                  PAY_PERIODS_FOR[role.engagement ?? 'full_time'][0]) as PostedPayPeriod,
                payMinInr: role.pay?.min ?? null,
                payMaxInr: role.pay?.max ?? null,
                applyMethod: posted.applyMethod,
                applyLink: posted.applyLink,
              }
            : undefined
        }
      />
    </Stack>
  );
}

const experienceText = (min: number | null, max: number | null): string | null => {
  if (min !== null && max !== null)
    return min === max ? plural(min, 'year') : `${min} to ${max} years`;
  if (min !== null) return `${plural(min, 'year')} or more`;
  return max !== null ? `Up to ${plural(max, 'year')}` : null;
};

export function RoleDetailView({
  role,
  applicants,
}: {
  role: CompanyRoleDetail;
  applicants: Applicant[];
}) {
  const experience = role.posted
    ? experienceText(role.posted.experienceMinYears, role.posted.experienceMaxYears)
    : null;
  return (
    <Frame
      kind="rail"
      right={
        <Card>
          <CardHeader title="About this role" />
          <dl className={`${styles.facts} ${styles.factsStacked}`}>
            {role.engagement ? (
              <>
                <dt>Kind of work</dt>
                <dd>{engagementText(role.engagement, role.contractMonths)}</dd>
              </>
            ) : null}
            <dt>Place</dt>
            <dd>
              {[role.places.join(', '), role.posted ? WORK_MODE_LABEL[role.posted.workMode] : null]
                .filter(Boolean)
                .join(' · ') || 'Not given'}
            </dd>
            <dt>Published pay</dt>
            <dd>{publishedPay(role.pay) ?? 'None published'}</dd>
            {experience ? (
              <>
                <dt>Experience</dt>
                <dd>{experience}</dd>
              </>
            ) : null}
            {role.posted && role.posted.skills.length > 0 ? (
              <>
                <dt>Skills</dt>
                <dd>{role.posted.skills.join(', ')}</dd>
              </>
            ) : null}
            <dt>How candidates apply</dt>
            <dd>{role.posted?.applyMethod === 'kaam' ? 'Through Rolish' : role.applyUrl}</dd>
            <dt>Listed</dt>
            <dd>{formatDay(role.listedAt)}</dd>
          </dl>
          {role.isEditable ? (
            <div className={styles.closeRole}>
              <RoleOpenButton roleId={role.roleId} isOpen={role.isOpen} />
              <p className={styles.quiet}>
                {role.isOpen
                  ? 'Candidates no longer see a closed role. You keep its applicants.'
                  : 'Reopen it to edit it or to be found by candidates again.'}
              </p>
            </div>
          ) : (
            <p className={styles.closeRole}>
              Read from your company’s public job board. Change it there and it updates here.
            </p>
          )}
        </Card>
      }
    >
      <PageHeader
        back={{ href: '/hiring/roles', label: 'Roles' }}
        title={role.title}
        subtitle={
          <span className={styles.roleState}>
            <Badge tone={role.isOpen ? 'green' : 'neutral'}>
              {role.isOpen ? 'Open' : 'Closed'}
            </Badge>
            {SOURCE_TEXT[role.source]}
          </span>
        }
        actions={
          role.isEditable && role.isOpen ? (
            <ButtonLink href={`/hiring/roles/${role.roleId}/edit`}>
              <Icon name="edit" size="sm" />
              Edit
            </ButtonLink>
          ) : undefined
        }
      />
      <Card data-testid="role-applications">
        <CardHeader title="Applicants" />
        <div className={styles.strip}>
          <StageCounts role={role} />
        </div>
        {applicants.length === 0 ? (
          <EmptyState art="hiring" icon="people" title="Nobody has applied yet" headingLevel={3}>
            When a candidate pitches or applies for this role, they appear here with exactly what
            they chose to send.
          </EmptyState>
        ) : (
          <ul className={`${styles.rows} ${styles.rowsNarrow}`}>
            {applicants.map((applicant) => (
              <ApplicantRow
                key={applicant.applicationId}
                applicant={applicant}
                testId="application-row"
                withRole={false}
              />
            ))}
          </ul>
        )}
        <OnlyNewest count={applicants.length} limit={APPLICANTS_SHOWN} what="applicants" />
      </Card>
      <Card>
        <CardHeader title="What candidates read" />
        <CardBody>
          {/* Plain text from a job post: rendered as text, never as markup. */}
          <div className={styles.description} data-testid="role-description">
            {descriptionBlocks(role.descriptionText).map((block, index) =>
              block.kind === 'list' ? (
                <ul key={index}>
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={index}>{block.text}</p>
              ),
            )}
          </div>
        </CardBody>
      </Card>
    </Frame>
  );
}

// --- team ------------------------------------------------------------------------------

export function TeamView({
  companyName,
  domain,
  team,
}: {
  companyName: string;
  domain: string | null;
  team: TeamMember[];
}) {
  return (
    <Frame kind="single">
      <PageHeader
        title="Team"
        subtitle={`Everyone here can post roles and see applications for ${companyName}.`}
      />
      <Stack>
        <Card>
          <ul className={styles.team} data-testid="team-list">
            {team.map((member, index) => (
              <li key={index}>
                <Avatar name={member.name} />
                <div>
                  <p className={styles.stepTitle}>{member.name}</p>
                  <p className={styles.quiet}>{member.jobTitle || 'No job title given'}</p>
                </div>
                {member.isYou ? <Badge>You</Badge> : null}
              </li>
            ))}
          </ul>
          <p className={styles.join}>
            <Icon name="plus" size="sm" />
            <span>
              To join, a colleague signs up on Rolish as a hiring member and checks their work email
              {domain ? ` at ${domain}` : ''}.
            </span>
          </p>
        </Card>
        <Card>
          <CardHeader
            title="Leave this company"
            subtitle="You stop acting for it. If nobody verified is left, its roles posted on Rolish are closed."
          />
          <CardBody>
            <LeaveButton companyName={companyName} />
          </CardBody>
        </Card>
      </Stack>
    </Frame>
  );
}
