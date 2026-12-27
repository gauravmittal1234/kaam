import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, ButtonLink, Card, CardHeader, EmptyState, Icon } from '@/components/ui';
import { engagementText, PAY_PERIODS_FOR, type PostedPayPeriod } from '@/lib/engagement';
import type {
  ApplicationDetail,
  ApplicationSummary,
  HiringHome,
  ThreadMessage,
} from '../applications';
import type { OwnApplication, OwnThread } from '../candidate';
import { APPLICATION_STAGES } from '../constants';
import { formatDay, formatDayTime, plural, publishedPay, SOURCE_TEXT, STAGE_TONE } from '../format';
import type { ApplyPreview } from '../intake';
import type { CompanyRoleDetail, CompanyRoleSummary } from '../roles';
import { ROLE_APPLICATIONS_SHOWN, STAGE_LABEL, THREAD_ON_HOLD, WORK_MODE_LABEL } from '../types';
import type { HiringAccount, TeamMember } from '../verify';
import {
  ApplyButton,
  CandidateMessageForm,
  HiringMessageForm,
  LeaveButton,
  NoteForm,
  RoleForm,
  RoleOpenButton,
  StageMover,
  ThreadSeenMarker,
  VerifyForm,
} from './HiringControls';
import styles from './hiring.module.css';

// --- shared pieces ---------------------------------------------------------------

/** Shown on every hiring screen until the person's work email is checked. */
export function VerifyFirst({ title }: { title: string }) {
  return (
    <Card>
      <CardHeader level={1} title={title} />
      <EmptyState
        title="Check your work email first"
        tall
        icon={<Icon name="shield" />}
        action={
          <ButtonLink href="/hiring/verify" variant="primary">
            Check my work email
          </ButtonLink>
        }
      >
        To post roles or see applications for a company, show that you work there: we email a
        one-time code to your address at the company’s own domain.
      </EmptyState>
    </Card>
  );
}

/** Shown on every hiring screen with company data while Rolish has the company on hold. */
export function CompanyOnHold({ title }: { title: string }) {
  return (
    <Card data-testid="company-on-hold">
      <CardHeader level={1} title={title} />
      <EmptyState
        title="Your company is on hold"
        tall
        icon={<Icon name="shield" />}
        action={<ButtonLink href="/hiring/team">Open the Team page</ButtonLink>}
      >
        Rolish is checking your company’s details. For now you cannot see applications, write to
        candidates or post roles. Nothing has been deleted.
      </EmptyState>
    </Card>
  );
}

function StageCounts({ role }: { role: CompanyRoleSummary }) {
  return (
    <ul className={styles.counts} aria-label={`Applications for ${role.title} by stage`}>
      {APPLICATION_STAGES.map((stage) => (
        <li key={stage} data-zero={role.counts[stage] === 0} data-testid={`count-${stage}`}>
          <strong>{role.counts[stage].toLocaleString('en-IN')}</strong>
          {STAGE_LABEL[stage]}
        </li>
      ))}
    </ul>
  );
}

const SOURCE_BADGE = {
  kaam: 'Posted on Rolish',
  feed: 'From your public job board',
  sample: 'Sample data',
} as const;

function RoleRow({ role }: { role: CompanyRoleSummary }) {
  return (
    <li data-testid="role-row">
      <div className={styles.listMain}>
        <Link href={`/hiring/roles/${role.roleId}`}>{role.title}</Link>
        <p>
          {[role.places.join(', '), `Listed ${formatDay(role.listedAt)}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <StageCounts role={role} />
      </div>
      <div className={styles.listSide}>
        <Badge tone={role.source === 'kaam' ? 'indigo' : 'neutral'}>
          {SOURCE_BADGE[role.source]}
        </Badge>
        <Badge tone={role.isOpen ? 'green' : 'neutral'}>{role.isOpen ? 'Open' : 'Closed'}</Badge>
      </div>
    </li>
  );
}

/** With more messages than this, the newest is out of sight when the page opens. */
const LONG_THREAD = 8;

function Thread({
  messages,
  mine,
  path,
  hasOlder,
  isOlder,
}: {
  messages: ThreadMessage[];
  mine: 'hiring' | 'candidate';
  /** The page this thread is on. */
  path: string;
  hasOlder: boolean;
  isOlder: boolean;
}) {
  return (
    <>
      <Pages
        what="messages"
        path={path}
        param="messagesBefore"
        first={messages[0]?.id}
        hasOlder={hasOlder}
        isOlder={isOlder}
      />
      {messages.length > LONG_THREAD && !isOlder ? (
        <p className={styles.toNewest}>
          <a href="#newest-message">Go to the newest message</a>
        </p>
      ) : null}
      <ol className={styles.thread} data-testid="application-thread">
        {messages.map((message, index) => (
          <li
            key={message.id}
            id={index === messages.length - 1 ? 'newest-message' : undefined}
            className={message.side === mine ? `${styles.bubble} ${styles.mine}` : styles.bubble}
          >
            <span className={styles.bubbleMeta}>
              {message.side === mine ? 'You' : message.senderName}
              {message.side === mine && mine === 'hiring' ? ` (${message.senderName})` : ''} ·{' '}
              {formatDayTime(message.sentAt)}
            </span>
            <div className={styles.letter}>
              {/* Text a person typed: rendered as text, never as markup. */}
              <div className={styles.letterBody} data-testid="thread-message">
                {message.body}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Above a list that is cut: the way to what came before, and back to the newest. */
function Pages({
  what,
  path,
  param,
  first,
  hasOlder,
  isOlder,
}: {
  what: 'messages' | 'notes';
  path: string;
  param: 'messagesBefore' | 'notesBefore';
  /** The oldest one on this page. */
  first?: number;
  hasOlder: boolean;
  /** This page is not the newest one. */
  isOlder: boolean;
}) {
  if (!hasOlder && !isOlder) return null;
  return (
    <nav className={styles.pages} aria-label={`Older and newer ${what}`}>
      {hasOlder && first ? (
        <ButtonLink href={`${path}?${param}=${first}`} size="sm">
          Show older {what}
        </ButtonLink>
      ) : null}
      {isOlder ? (
        <ButtonLink href={path} size="sm" variant="ghost">
          Back to the newest
        </ButtonLink>
      ) : null}
    </nav>
  );
}

/** Said where a list is cut: the newest are shown, and there may be older ones. */
function OnlyNewest({ count, limit, what }: { count: number; limit: number; what: string }) {
  if (count < limit) return null;
  return (
    <p className={styles.small}>
      Only the newest {limit.toLocaleString('en-IN')} {what} are shown.
    </p>
  );
}

/** What stands between this person and full use of their company's place on Rolish. */
function AccountNotices({ account }: { account: HiringAccount }) {
  const { company, recheck } = account;
  if (!company || (company.isReviewed && !recheck?.isDueSoon)) return null;
  return (
    <Card>
      <div className={styles.section}>
        {company.isReviewed ? null : (
          <p className={`${styles.notice} ${styles.warn}`} data-testid="waiting-for-review">
            <Icon name="alert" size="sm" />
            <span>
              {company.name} is waiting for review by Rolish. You can post roles now, and candidates
              see them marked “Not reviewed by Rolish” with your domain
              {company.domain ? ` (${company.domain})` : ''}. Until the review is done, nobody can
              apply through Rolish and no pitches appear here.
            </span>
          </p>
        )}
        {recheck?.isDueSoon ? (
          <p className={`${styles.notice} ${styles.warn}`} data-testid="recheck-due">
            <Icon name="alert" size="sm" />
            <span>
              Check your work email again by {formatDay(recheck.by)}. After that you stop acting for{' '}
              {company.name} until you do. <Link href="/hiring/verify">Check it now</Link>
            </span>
          </p>
        ) : null}
      </div>
    </Card>
  );
}

// --- hiring home -----------------------------------------------------------------

export function HiringHomeView({ account, home }: { account: HiringAccount; home: HiringHome }) {
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={account.company?.name ?? 'Hiring'}
          subtitle="Your roles and the people who applied to them."
          actions={
            <ButtonLink href="/hiring/roles/new" variant="primary" size="sm">
              Post a role
            </ButtonLink>
          }
        />
      </Card>
      <AccountNotices account={account} />

      <Card data-testid="needs-attention">
        <CardHeader
          title="Needs attention"
          subtitle="New applications, and messages from candidates that nobody has answered."
        />
        {home.attention.length === 0 ? (
          <EmptyState title="Nothing is waiting">
            New applications and unanswered messages will be listed here.
          </EmptyState>
        ) : (
          <ul className={styles.list}>
            {home.attention.map((item) => (
              <li key={`${item.kind}-${item.applicationId}`} data-testid="attention-item">
                <div className={styles.listMain}>
                  <Link href={`/hiring/applications/${item.applicationId}`}>
                    {item.candidateName}
                  </Link>
                  <p>
                    {item.roleTitle} · {formatDayTime(item.at)}
                  </p>
                </div>
                <div className={styles.listSide}>
                  <Badge tone={item.kind === 'new_application' ? 'amber' : 'indigo'}>
                    {item.kind === 'new_application' ? 'New application' : 'Message to answer'}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card data-testid="home-roles">
        <CardHeader
          title="Roles"
          subtitle={
            home.roles.length > 0
              ? `${plural(home.roles.length, 'role')}, open ones first.`
              : undefined
          }
          actions={
            home.roles.length > 0 ? (
              <ButtonLink href="/hiring/roles" size="sm">
                All roles
              </ButtonLink>
            ) : undefined
          }
        />
        {home.roles.length === 0 ? (
          <EmptyState
            title="No roles yet"
            action={
              <ButtonLink href="/hiring/roles/new" variant="primary">
                Post a role
              </ButtonLink>
            }
          >
            Post a role and it is matched to candidates like any other. Applications appear here.
          </EmptyState>
        ) : (
          <ul className={styles.list}>
            {home.roles.slice(0, 8).map((role) => (
              <RoleRow key={role.roleId} role={role} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// --- work email --------------------------------------------------------------------

const HELD_TEXT = {
  waiting: (name: string, domain: string) =>
    `Your address at ${domain} is confirmed. A company called ${name} is already on Rolish, so a person at Rolish has to look at whether yours is the same one. Until then you cannot act for it. Come back to this page to see the result.`,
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
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Your work email"
          subtitle="Checking it shows you work at the company. It is the only thing “verified” means here."
        />
        {held ? (
          <div className={styles.section}>
            <p
              className={`${styles.notice} ${held.status === 'waiting' || held.status === 'refused' ? styles.warn : styles.good}`}
              role="status"
              data-testid="company-held"
            >
              <Icon name="info" size="sm" />
              <span>{HELD_TEXT[held.status](held.name, held.domain)}</span>
            </p>
          </div>
        ) : null}
        {company ? (
          <div className={styles.section} data-testid="verified-summary">
            <p className={`${styles.notice} ${styles.good}`}>
              <Icon name="check" size="sm" />
              <span>
                Work email checked{account.verifiedAt ? ` on ${formatDay(account.verifiedAt)}` : ''}
                . You can act for {company.name}.
              </span>
            </p>
            <dl className={styles.facts}>
              <dt>Name</dt>
              <dd>{account.displayName ?? 'Not given'}</dd>
              <dt>Job title</dt>
              <dd>{account.jobTitle ?? 'Not given'}</dd>
              <dt>Work email</dt>
              <dd>{account.workEmail}</dd>
              <dt>Company</dt>
              <dd>
                {company.name}
                {company.domain ? ` (${company.domain})` : ''}
              </dd>
              <dt>Company status</dt>
              <dd>
                {company.isOnHold
                  ? 'On hold while Rolish checks your company’s details.'
                  : company.isReviewed
                    ? 'Reviewed by Rolish'
                    : 'Not reviewed yet. Rolish looks at every company added here. Until then candidates see “Not reviewed by Rolish” on your roles, and cannot apply through Rolish.'}
              </dd>
              {recheck ? (
                <>
                  <dt>Check again by</dt>
                  <dd>{formatDay(recheck.by)}</dd>
                </>
              ) : null}
            </dl>
            <div className={styles.row}>
              <ButtonLink href="/hiring" variant="primary" size="sm">
                Go to hiring home
              </ButtonLink>
            </div>
          </div>
        ) : (
          <VerifyForm
            displayName={account.displayName ?? ''}
            jobTitle={account.jobTitle ?? ''}
            pendingEmail={account.pending?.email ?? null}
          />
        )}
      </Card>
      {company && recheck?.isDueSoon ? (
        <Card data-testid="recheck">
          <CardHeader
            title="Check it again"
            subtitle={`We ask every so often, so people who have left a company do not keep its candidates. Do it by ${formatDay(recheck.by)}.`}
          />
          <VerifyForm
            displayName={account.displayName ?? ''}
            jobTitle={account.jobTitle ?? ''}
            pendingEmail={account.pending?.email ?? null}
            email={account.workEmail ?? undefined}
          />
        </Card>
      ) : null}
      {company ? null : (
        <Card>
          <CardHeader title="How the check works" />
          <ol className={styles.steps}>
            <li>Enter your address at your company’s own domain.</li>
            <li>We email a one-time code to that address.</li>
            <li>
              Enter the code. You can then post roles and see applications for that company only.
            </li>
          </ol>
        </Card>
      )}
    </div>
  );
}

// --- roles ---------------------------------------------------------------------------

export function RolesView({ roles }: { roles: CompanyRoleSummary[] }) {
  return (
    <Card>
      <CardHeader
        level={1}
        title="Roles"
        subtitle="Roles you posted on Rolish can be edited. Roles read from your public job board can be viewed."
        actions={
          <ButtonLink href="/hiring/roles/new" variant="primary" size="sm">
            Post a role
          </ButtonLink>
        }
      />
      {roles.length === 0 ? (
        <EmptyState
          title="No roles yet"
          tall
          action={
            <ButtonLink href="/hiring/roles/new" variant="primary">
              Post a role
            </ButtonLink>
          }
        >
          Post a role and it is matched to candidates like any other.
        </EmptyState>
      ) : (
        <ul className={styles.list} data-testid="roles-list">
          {roles.map((role) => (
            <RoleRow key={role.roleId} role={role} />
          ))}
        </ul>
      )}
    </Card>
  );
}

export function RoleFormView({ role }: { role?: CompanyRoleDetail }) {
  const posted = role?.posted;
  return (
    <div className={styles.stack}>
      <Link href={role ? `/hiring/roles/${role.roleId}` : '/hiring/roles'} className={styles.back}>
        ← {role ? role.title : 'Roles'}
      </Link>
      <Card>
        <CardHeader
          level={1}
          title={role ? 'Edit role' : 'Post a role'}
          subtitle="Candidates see this role in their matches, marked as posted on Rolish."
        />
        <RoleForm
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
      </Card>
    </div>
  );
}

export function RoleDetailView({
  role,
  applications,
}: {
  role: CompanyRoleDetail;
  applications: ApplicationSummary[];
}) {
  const pay = publishedPay(role.pay);
  return (
    <div className={styles.stack}>
      <Link href="/hiring/roles" className={styles.back}>
        ← Roles
      </Link>
      <Card>
        <div className={styles.head}>
          <div className={styles.row}>
            <Badge tone={role.isOpen ? 'green' : 'neutral'}>
              {role.isOpen ? 'Open' : 'Closed'}
            </Badge>
            <Badge tone={role.source === 'kaam' ? 'indigo' : 'neutral'}>
              {SOURCE_BADGE[role.source]}
            </Badge>
          </div>
          <h1>{role.title}</h1>
          <p className={styles.small}>
            {[
              role.engagement ? engagementText(role.engagement, role.contractMonths) : null,
              role.posted ? WORK_MODE_LABEL[role.posted.workMode] : null,
              role.places.join(', '),
              `Listed ${formatDay(role.listedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <StageCounts role={role} />
          {role.isEditable ? (
            <div className={styles.row}>
              {role.isOpen ? (
                <ButtonLink href={`/hiring/roles/${role.roleId}/edit`} size="sm">
                  Edit
                </ButtonLink>
              ) : null}
              <RoleOpenButton roleId={role.roleId} isOpen={role.isOpen} />
            </div>
          ) : (
            <p className={styles.notice}>
              <Icon name="info" size="sm" />
              <span>
                This role is read from your company’s public job board, so it cannot be edited here.
                Change it on the job board and it updates here.
              </span>
            </p>
          )}
        </div>
      </Card>

      <Card data-testid="role-applications">
        <CardHeader
          title="Applications"
          subtitle={
            applications.length > 0
              ? `${plural(applications.length, 'application')}, newest first.`
              : undefined
          }
        />
        {applications.length === 0 ? (
          <EmptyState title="No applications yet">
            When a candidate pitches or applies for this role, they appear here with exactly what
            they chose to send.
          </EmptyState>
        ) : (
          <ul className={styles.list}>
            {applications.map((application) => (
              <li key={application.applicationId} data-testid="application-row">
                <div className={styles.listMain}>
                  <Link href={`/hiring/applications/${application.applicationId}`}>
                    {application.candidateName}
                  </Link>
                  <p>
                    {SOURCE_TEXT[application.source]} · {formatDayTime(application.receivedAt)}
                    {application.noteCount > 0 ? ` · ${plural(application.noteCount, 'note')}` : ''}
                  </p>
                </div>
                <div className={styles.listSide}>
                  {application.unreadFromCandidate > 0 ? (
                    <span className={styles.unread}>
                      {application.unreadFromCandidate}
                      <span className="visually-hidden"> unread messages</span>
                    </span>
                  ) : null}
                  <Badge tone={STAGE_TONE[application.stage]}>
                    {STAGE_LABEL[application.stage]}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
        <OnlyNewest
          count={applications.length}
          limit={ROLE_APPLICATIONS_SHOWN}
          what="applications"
        />
      </Card>

      <Card>
        <CardHeader title="What candidates see" />
        <div className={styles.section}>
          <dl className={styles.facts}>
            <dt>Published pay</dt>
            <dd>{pay ?? 'None published'}</dd>
            <dt>How to apply</dt>
            <dd>{role.posted?.applyMethod === 'kaam' ? 'Apply through Rolish' : role.applyUrl}</dd>
          </dl>
          <div className={styles.letter}>
            {/* Plain text from a job post: rendered as text, never as markup. */}
            <div className={styles.letterBody} data-testid="role-description">
              {role.descriptionText}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// --- one application ---------------------------------------------------------------

export function ApplicationView({
  application,
  children,
}: {
  application: ApplicationDetail;
  /** Cards for this application from other modules: interviews, offers. */
  children?: ReactNode;
}) {
  const path = `/hiring/applications/${application.applicationId}`;
  const isOlder = application.paged.messagesBefore !== undefined;
  // Only the newest page marks the thread as read: an older one does not show what is new.
  const unread = !isOlder && application.messages.some((message) => message.isUnread);
  return (
    <div className={styles.stack}>
      {unread ? <ThreadSeenMarker applicationId={application.applicationId} side="hiring" /> : null}
      <Link href={`/hiring/roles/${application.roleId}`} className={styles.back}>
        ← {application.roleTitle}
      </Link>
      <Card>
        <div className={styles.head}>
          <div className={styles.row}>
            <Badge tone={STAGE_TONE[application.stage]}>
              <span data-testid="application-stage">{STAGE_LABEL[application.stage]}</span>
            </Badge>
            {application.roleIsOpen ? null : <Badge>Role closed</Badge>}
          </div>
          <h1 data-testid="candidate-name">{application.candidateName}</h1>
          <p className={styles.small}>
            {application.roleTitle} · {SOURCE_TEXT[application.source]} ·{' '}
            {formatDayTime(application.receivedAt)}
          </p>
          <StageMover applicationId={application.applicationId} current={application.stage} />
          <p className={styles.small}>
            The candidate is told, in neutral words, when you move them to Shortlisted, Interview,
            Offer, Hired or Not moving forward. Your notes are never shared.
          </p>
        </div>
      </Card>

      <div className={styles.split}>
        <div className={styles.side} data-testid="application-content">
          <Card>
            <CardHeader
              title="What the candidate sent"
              subtitle="This is everything they chose to share. Rolish shows you nothing else about them."
            />
            <div className={styles.section}>
              <h3>Pitch email</h3>
              <div className={styles.letter}>
                <div className={styles.letterHead}>
                  <strong>{application.emailSubject}</strong>
                </div>
                <div className={styles.letterBody}>{application.emailBody}</div>
              </div>
            </div>
            <div className={styles.section}>
              <h3>Case study</h3>
              <div className={styles.letter}>
                {application.caseStudyTitle ? (
                  <div className={styles.letterHead}>
                    <strong>{application.caseStudyTitle}</strong>
                  </div>
                ) : null}
                <div className={styles.letterBody}>{application.caseStudyBody}</div>
              </div>
            </div>
            <div className={styles.section}>
              <h3>Tailored resume</h3>
              <div className={styles.letter}>
                <div className={styles.letterBody}>{application.resumeBody}</div>
              </div>
            </div>
            {application.hasVoiceIntro ? (
              <div className={styles.section}>
                <h3>Voice intro</h3>
                <audio
                  className={styles.audio}
                  controls
                  preload="none"
                  src={`/api/hiring/applications/${application.applicationId}/voice`}
                />
              </div>
            ) : null}
          </Card>
        </div>

        <div className={styles.side}>
          {children}
          <Card data-testid="notes-card">
            <CardHeader
              title="Private notes"
              subtitle="For your company’s verified hiring team only."
            />
            <div className={styles.section}>
              <Pages
                what="notes"
                path={path}
                param="notesBefore"
                first={application.notes[0]?.id}
                hasOlder={application.hasOlderNotes}
                isOlder={application.paged.notesBefore !== undefined}
              />
              {application.notes.length > 0 ? (
                <ul className={styles.notes}>
                  {application.notes.map((note) => (
                    <li key={note.id} className={styles.note} data-testid="note">
                      <p>{note.body}</p>
                      <span>
                        {note.isYours ? 'You' : note.authorName} · {formatDayTime(note.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <NoteForm applicationId={application.applicationId} />
            </div>
          </Card>

          <Card data-testid="messages-card">
            <CardHeader
              title="Messages"
              subtitle="Between your team and the candidate, inside Rolish."
            />
            {application.messages.length > 0 || isOlder ? (
              <Thread
                messages={application.messages}
                mine="hiring"
                path={path}
                hasOlder={application.hasOlderMessages}
                isOlder={isOlder}
              />
            ) : null}
            <div className={styles.section}>
              <HiringMessageForm applicationId={application.applicationId} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// --- team ------------------------------------------------------------------------------

export function TeamView({ companyName, team }: { companyName: string; team: TeamMember[] }) {
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Team"
          subtitle={`People whose work email at ${companyName} is checked. Each of them can post roles and see applications.`}
        />
        <ul className={styles.list} data-testid="team-list">
          {team.map((member, index) => (
            <li key={index}>
              <div className={styles.listMain}>
                <strong>{member.name}</strong>
                <p>{member.jobTitle || 'No job title given'}</p>
              </div>
              {member.isYou ? (
                <div className={styles.listSide}>
                  <Badge>You</Badge>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader
          title="Leave"
          subtitle="You stop acting for this company. If nobody verified is left, its roles posted on Rolish are closed."
        />
        <div className={styles.section}>
          <LeaveButton companyName={companyName} />
        </div>
      </Card>
    </div>
  );
}

// --- candidate side ----------------------------------------------------------------------

/** Shown to the candidate before they press Send, when the company's hiring team is on Rolish. */
export function AlsoOnRolishNotice({
  companyName,
  hasVoiceIntro,
}: {
  companyName: string;
  hasVoiceIntro: boolean;
}) {
  return (
    <Card data-testid="also-on-rolish">
      <div className={styles.section}>
        <p className={styles.notice}>
          <Icon name="info" size="sm" />
          <span>
            People at {companyName} whose work email is checked use Rolish. When you send this
            pitch, they also see it on Rolish: your name, this email, the case study and the
            tailored resume
            {hasVoiceIntro ? ', and your voice intro' : ''}. They see nothing else about you, and
            never your pay.
          </span>
        </p>
      </div>
    </Card>
  );
}

/** Exactly what the hiring team would receive, for the candidate to approve. */
export function ApplyPreviewView({ preview }: { preview: ApplyPreview }) {
  return (
    <div className={styles.stack}>
      <Link href={`/pitches/${preview.pitchId}`} className={styles.back}>
        ← Your pitch
      </Link>
      <Card>
        <div className={styles.head}>
          <h1>Apply through Rolish</h1>
          <p className={styles.small}>
            {preview.roleTitle} · {preview.companyName}
            {preview.companyDomain ? ` (${preview.companyDomain})` : ''}
            {preview.isCompanyReviewed ? '' : ' · Not reviewed by Rolish'}
          </p>
          {preview.applicationId !== null ? (
            <>
              <p className={`${styles.notice} ${styles.good}`} data-testid="applied-notice">
                <Icon name="check" size="sm" />
                <span>You applied. The hiring team has this pitch on Rolish.</span>
              </p>
              <div className={styles.row}>
                <ButtonLink href={`/tracker/${preview.pitchId}`} variant="primary" size="sm">
                  Open in the tracker
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              <p className={styles.notice}>
                <Icon name="info" size="sm" />
                <span>
                  This goes to the people at {preview.companyName} whose work email
                  {preview.companyDomain ? ` at ${preview.companyDomain}` : ''} is checked. They see
                  your name and exactly what is below, and nothing else: not your pay, your other
                  applications, your matches or your contact details. No email is sent.
                </span>
              </p>
              {preview.blockers.length > 0 ? (
                <ul className={`${styles.notice} ${styles.warn}`} data-testid="apply-blockers">
                  {preview.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              ) : (
                <ApplyButton pitchId={preview.pitchId} fingerprint={preview.fingerprint} />
              )}
              <div className={styles.row}>
                <ButtonLink href={`/pitches/${preview.pitchId}`} size="sm">
                  Edit the pitch first
                </ButtonLink>
              </div>
            </>
          )}
        </div>
      </Card>
      <Card data-testid="apply-content">
        <CardHeader
          title={preview.applicationId === null ? 'What will be sent' : 'What you sent'}
          subtitle={`From ${preview.candidateName}`}
        />
        <div className={styles.section}>
          <h3>Pitch email</h3>
          <div className={styles.letter}>
            <div className={styles.letterHead}>
              <strong>{preview.subject}</strong>
            </div>
            <div className={styles.letterBody}>{preview.body}</div>
          </div>
        </div>
        <div className={styles.section}>
          <h3>Case study</h3>
          <div className={styles.letter}>
            {preview.caseStudyTitle ? (
              <div className={styles.letterHead}>
                <strong>{preview.caseStudyTitle}</strong>
              </div>
            ) : null}
            <div className={styles.letterBody}>{preview.caseStudyBody}</div>
          </div>
        </div>
        <div className={styles.section}>
          <h3>Tailored resume</h3>
          <div className={styles.letter}>
            <div className={styles.letterBody}>{preview.resumeBody}</div>
          </div>
        </div>
        <div className={styles.section}>
          <h3>Voice intro</h3>
          <p className={styles.small}>
            {preview.includesVoiceIntro
              ? 'Included: the hiring team can play your saved voice intro.'
              : 'Not included.'}
          </p>
        </div>
      </Card>
    </div>
  );
}

const OWN_STAGE_TONE = STAGE_TONE;

/** On the candidate's tracker page for one pitch: where the application stands with the company. */
export function OwnApplicationCard({ application }: { application: OwnApplication }) {
  return (
    <Card data-testid="hiring-application-card" data-application-id={application.applicationId}>
      <CardHeader
        title="With the hiring team on Rolish"
        subtitle={`${application.companyName} has this pitch on Rolish. Updates from them appear here.`}
        actions={
          application.stage ? (
            <Badge tone={OWN_STAGE_TONE[application.stage]}>
              <span data-testid="hiring-stage">{STAGE_LABEL[application.stage]}</span>
            </Badge>
          ) : undefined
        }
      />
      <ol className={styles.timeline} data-testid="hiring-timeline">
        {application.timeline.map((event) => (
          <li key={event.id}>
            <span>{event.text}</span>
            <span className={styles.small}>{formatDayTime(event.occurredAt)}</span>
          </li>
        ))}
      </ol>
      {application.isOnHold ? (
        <div className={styles.section}>
          <p className={styles.small} data-testid="hiring-on-hold">
            {THREAD_ON_HOLD}
          </p>
        </div>
      ) : null}
      {application.canReply ? (
        <div className={styles.section}>
          <div className={styles.row}>
            <ButtonLink href={`/messages/hiring/${application.applicationId}`} size="sm">
              {application.isOnHold
                ? 'Open messages with the hiring team'
                : application.unreadMessages > 0
                  ? `Read ${plural(application.unreadMessages, 'new message')}`
                  : application.messageCount > 0
                    ? 'Open messages with the hiring team'
                    : 'Write to the hiring team'}
            </ButtonLink>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/** On the candidate's Messages page: threads with hiring teams, where there are any. */
export function OwnThreadsCard({ applications }: { applications: OwnApplication[] }) {
  const threads = applications.filter((application) => application.messageCount > 0);
  if (threads.length === 0) return null;
  return (
    <Card data-testid="hiring-threads">
      <CardHeader
        title="From hiring teams on Rolish"
        subtitle="Messages a company’s hiring team wrote to you here. They stay inside Rolish."
      />
      <ul className={styles.list}>
        {threads.map((thread) => (
          <li key={thread.applicationId}>
            <div className={styles.listMain}>
              <Link href={`/messages/hiring/${thread.applicationId}`}>{thread.roleTitle}</Link>
              <p>
                {thread.companyName}
                {thread.lastMessageAt ? ` · ${formatDayTime(thread.lastMessageAt)}` : ''}
              </p>
            </div>
            <div className={styles.listSide}>
              {thread.unreadMessages > 0 ? (
                <span className={styles.unread}>
                  {thread.unreadMessages}
                  <span className="visually-hidden"> new messages</span>
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function OwnThreadView({ thread }: { thread: OwnThread }) {
  const isOlder = thread.messagesBefore !== undefined;
  const unread = !isOlder && thread.messages.some((message) => message.isUnread);
  return (
    <div className={styles.stack}>
      {unread ? <ThreadSeenMarker applicationId={thread.applicationId} side="candidate" /> : null}
      <Link href="/messages" className={styles.back}>
        ← Messages
      </Link>
      <Card>
        <div className={styles.head}>
          <h1>{thread.roleTitle}</h1>
          <p className={styles.small}>{thread.companyName} · hiring team on Rolish</p>
          <div className={styles.row}>
            <ButtonLink href={`/tracker/${thread.pitchId}`} size="sm">
              Open in the tracker
            </ButtonLink>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader
          title="Conversation"
          subtitle="Stored in Rolish. Nothing here is sent by email."
        />
        {thread.messages.length === 0 && !isOlder ? (
          <EmptyState title="No messages yet">
            When the hiring team writes to you, it appears here and you can reply.
          </EmptyState>
        ) : (
          <Thread
            messages={thread.messages}
            mine="candidate"
            path={`/messages/hiring/${thread.applicationId}`}
            hasOlder={thread.hasOlder}
            isOlder={isOlder}
          />
        )}
        {thread.canReply ? (
          <div className={styles.section}>
            <CandidateMessageForm applicationId={thread.applicationId} />
          </div>
        ) : thread.isOnHold ? (
          <div className={styles.section}>
            <p className={`${styles.notice} ${styles.warn}`} data-testid="thread-on-hold">
              <Icon name="alert" size="sm" />
              <span>{THREAD_ON_HOLD}</span>
            </p>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

/** On a candidate's role page, for a role posted on Rolish that takes applications here. */
export function ApplyThroughRolishCard({
  pitchId,
  isDrafted,
  applied,
  canPitch,
  isCompanyReviewed,
  isCompanyOnHold = false,
}: {
  pitchId: number | null;
  /** The pitch has its email, case study and resume. */
  isDrafted: boolean;
  applied: boolean;
  canPitch: boolean;
  /** Until Rolish has reviewed the company, nothing can be applied for here. */
  isCompanyReviewed: boolean;
  isCompanyOnHold?: boolean;
}) {
  return (
    <Card data-testid="apply-rolish-card">
      <CardHeader
        title="Apply through Rolish"
        subtitle={
          isCompanyReviewed || applied
            ? 'This company takes applications here. You approve exactly what they see before anything goes.'
            : undefined
        }
      />
      <div className={styles.section}>
        {applied && pitchId ? (
          <div className={styles.row}>
            <Badge tone="green">Applied</Badge>
            <ButtonLink href={`/tracker/${pitchId}`} size="sm">
              Open in the tracker
            </ButtonLink>
          </div>
        ) : !isCompanyReviewed ? (
          <p className={styles.small}>
            {isCompanyOnHold
              ? 'Not open for now: this company is on hold while Rolish checks its details.'
              : 'Not open yet: Rolish has not reviewed this company. When it has, you can apply here.'}
          </p>
        ) : pitchId && isDrafted ? (
          <div className={styles.row}>
            <ButtonLink href={`/apply/${pitchId}`} variant="primary" size="sm">
              Review and apply
            </ButtonLink>
          </div>
        ) : pitchId ? (
          <div className={styles.row}>
            <p className={styles.small}>Your pitch for this role is not drafted yet.</p>
            <ButtonLink href={`/pitches/${pitchId}`} size="sm">
              Open your pitch
            </ButtonLink>
          </div>
        ) : (
          <p className={styles.small}>
            {canPitch
              ? 'Start a pitch for this role first. When it is drafted, you can review it and apply here.'
              : 'Applying needs a pitch for this role. Pitch drafting is not switched on in this build.'}
          </p>
        )}
      </div>
    </Card>
  );
}
