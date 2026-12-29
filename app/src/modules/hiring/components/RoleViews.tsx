import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  Board,
  BoardCard,
  ButtonLink,
  Card,
  DataTable,
  EmptyState,
  Icon,
  PageHeader,
  Sparkline,
  Stack,
  TipSlot,
  type Column,
} from '@/components/ui';
import { descriptionBlocks } from '@/lib/description-blocks';
import { workText } from '@/lib/engagement';
import { APPLICATION_STAGES } from '../constants';
import { formatDay, plural, publishedPay, SOURCE_TEXT as CAME_BY } from '../format';
import type { Applicant } from '../inbox';
import type { CompanyRoleDetail, CompanyRoleSummary } from '../roles';
import { APPLICANTS_SHOWN, CLOSED_STAGES, IN_REVIEW, STAGE_LABEL } from '../types';
import { Clamp } from './Clamp';
import { BackgroundLine } from './BackgroundLine';
import { CopyLink, RoleOpenButton, StageMover } from './HiringControls';
import { NEED } from './needs';
import { RoleDrafts } from './RoleDrafts';
import { OnlyNewest } from './parts';
import styles from './roles.module.css';

const SOURCE_TEXT = {
  kaam: 'Posted on Rolish',
  feed: 'From your public job board',
  sample: 'Sample data',
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const openFor = (at: Date | null, now: Date) => {
  if (!at) return 'No date given';
  const days = Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS));
  return days === 0 ? 'Under a day' : plural(days, 'day');
};

/** Most to read first: new applicants, then anybody at all. Within each the order stays. */
export const busiestFirst = (roles: CompanyRoleSummary[]) =>
  [...roles].sort((a, b) => b.counts.new - a.counts.new || b.total - a.total);

/** Where everybody for a role stands, as one bar: each stage as wide as it has people. */
function StageBar({ counts, total }: Pick<CompanyRoleSummary, 'counts' | 'total'>) {
  const shown = APPLICATION_STAGES.filter((stage) => counts[stage] > 0);
  const starts = shown.map((_, index) =>
    shown.slice(0, index).reduce((sum, stage) => sum + counts[stage], 0),
  );
  const at = (people: number) => Math.round((people / total) * 1000) / 10;
  return (
    <svg
      className={styles.stageBar}
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      role="img"
      aria-label={shown.map((stage) => `${STAGE_LABEL[stage]}: ${counts[stage]}`).join(', ')}
    >
      {shown.map((stage, index) => (
        <rect
          key={stage}
          data-stage={stage}
          x={at(starts[index] ?? 0)}
          width={Math.max(1, at(counts[stage]) - (index === shown.length - 1 ? 0 : 1))}
          height="6"
        />
      ))}
    </svg>
  );
}

/** Open this long with nobody in it, a role is worth another look. */
const QUIET_DAYS = 7;

/**
 * What to do about an open role nobody came for, only when there is a reason to: it shows no
 * pay, or it has been open for a week. While Rolish checks the company there is nothing to do. A
 * role from a job board is changed there.
 */
function stepFor(role: CompanyRoleSummary, now: Date, isInReview: boolean) {
  if (!role.isOpen || isInReview) return null;
  if (!role.isEditable) {
    return {
      href: `/hiring/roles/new?from=${role.roleId}`,
      label: 'Post it here to take applications',
      short: 'Post it here',
    };
  }
  const days = role.listedAt ? (now.getTime() - role.listedAt.getTime()) / DAY_MS : 0;
  const label = !role.hasPay ? 'Add the pay' : days >= QUIET_DAYS ? 'Improve the role' : null;
  return label ? { href: `/hiring/roles/${role.roleId}/edit`, label, short: label } : null;
}

function EmptyRoleStep({
  role,
  now,
  isInReview,
  isShort,
}: {
  role: CompanyRoleSummary;
  now: Date;
  isInReview: boolean;
  isShort?: boolean;
}) {
  const step = stepFor(role, now, isInReview);
  return step ? (
    <Link href={step.href} className={styles.step}>
      {isShort ? step.short : step.label}
      <span className="visually-hidden">: {role.title}</span>
    </Link>
  ) : null;
}

/** Roles to compare down a column. The whole row opens the role with its people. */
export function RolesTable({
  roles,
  arrivals,
  caption,
  now,
  isPlaceUnder,
  isInReview = false,
}: {
  roles: CompanyRoleSummary[];
  arrivals: Map<number, number[]>;
  caption: string;
  now: Date;
  /** With no room for a column of its own, the place stands under the title. */
  isPlaceUnder?: boolean;
  /** Rolish has not reviewed the company: nobody can apply, and that is the reason. */
  isInReview?: boolean;
}) {
  const nobody = (role: CompanyRoleSummary) =>
    !role.isOpen ? 'Nobody' : isInReview && role.isEditable ? 'Waiting for review' : 'Nobody yet';
  // With nobody in any of them there are no figures to compare, only what to do about it.
  const isEmpty = roles.every((role) => role.total === 0);
  const all: Column<CompanyRoleSummary>[] = [
    {
      key: 'role',
      header: 'Role',
      cell: (role) => (
        <>
          {role.title}
          {isPlaceUnder ? (
            <span className={styles.placeUnder}> {role.places.join(', ') || 'No place given'}</span>
          ) : null}
        </>
      ),
      onPhone: 'title',
    },
    {
      key: 'place',
      header: 'Place',
      cell: (role) => (
        <>
          {role.places.join(', ') || 'Not given'}
          <span className={styles.phoneOnly}>
            {role.total > 0 ? ` · ${plural(role.total, 'applicant')}` : ` · ${nobody(role)}`}
            {role.total > 0 ? (
              <StageBar {...role} />
            ) : (
              <EmptyRoleStep role={role} now={now} isInReview={isInReview} isShort={isPlaceUnder} />
            )}
          </span>
        </>
      ),
      onPhone: 'detail',
    },
    {
      key: 'new',
      header: 'New',
      cell: (role) =>
        role.counts.new > 0 ? (
          <span className={styles.new}>
            {role.counts.new.toLocaleString('en-IN')}
            <span className={styles.phoneOnly}>new</span>
          </span>
        ) : role.total > 0 ? (
          <span className={styles.quiet}>0</span>
        ) : null,
      isNumber: true,
      onPhone: 'value',
    },
    {
      key: 'applicants',
      header: isEmpty ? 'Applicants' : 'Everyone by stage',
      cell: (role) =>
        role.total > 0 ? (
          <span className={styles.people}>
            <b>{role.total.toLocaleString('en-IN')}</b>
            <StageBar {...role} />
          </span>
        ) : (
          <span className={styles.quiet}>
            {nobody(role)}
            <EmptyRoleStep role={role} now={now} isInReview={isInReview} isShort={isPlaceUnder} />
          </span>
        ),
    },
    {
      key: 'trend',
      header: 'Last 14 days',
      cell: (role) => {
        const points = arrivals.get(role.roleId);
        if (points) return <Sparkline label="New applicants, last 14 days" points={points} />;
        return role.total > 0 ? <span className={styles.quiet}>None</span> : null;
      },
    },
    {
      key: 'listed',
      header: 'Listed for',
      cell: (role) => openFor(role.listedAt, now),
      isNumber: true,
    },
  ];
  const columns = isEmpty ? all.filter(({ key }) => key !== 'new' && key !== 'trend') : all;
  return (
    <div className={styles.table}>
      <DataTable
        caption={caption}
        columns={columns}
        rows={roles}
        rowKey={(role) => role.roleId}
        rowHref={(role) => `/hiring/roles/${role.roleId}`}
        rowTestId="role-row"
      />
    </div>
  );
}

const postRole = (
  <ButtonLink href="/hiring/roles/new" variant="primary">
    <Icon name="plus" size="sm" />
    Post a role
  </ButtonLink>
);

export function RolesView({
  roles,
  arrivals,
  now,
  isInReview,
  person,
}: {
  roles: CompanyRoleSummary[];
  arrivals: Map<number, number[]>;
  now: Date;
  isInReview: boolean;
  /** Whose drafts this browser may show. */
  person: number;
}) {
  const open = roles.filter((role) => role.isOpen);
  const closed = roles.filter((role) => !role.isOpen);
  if (roles.length === 0) {
    return (
      <Stack>
        <PageHeader title="Roles" />
        <RoleDrafts person={person} />
        <Card>
          <EmptyState art="hiring" icon="briefcase" title="No roles yet" tall action={postRole}>
            Say what you need. Candidates it fits see it in their jobs.
          </EmptyState>
        </Card>
      </Stack>
    );
  }
  const part = (title: string, list: CompanyRoleSummary[], none?: ReactNode) => (
    <section className={styles.part}>
      <h2>
        {title} <span>{list.length.toLocaleString('en-IN')}</span>
      </h2>
      <Card>
        {list.length > 0 ? (
          <RolesTable
            roles={list}
            arrivals={arrivals}
            caption={`${title} roles`}
            now={now}
            isInReview={isInReview}
          />
        ) : (
          none
        )}
      </Card>
    </section>
  );
  return (
    <Stack>
      <PageHeader title="Roles" actions={postRole} />
      {isInReview ? <ReviewNote /> : null}
      <div className={styles.parts} data-testid="roles-list">
        <RoleDrafts person={person} />
        {part(
          'Open',
          busiestFirst(open),
          <p className={styles.none}>No role is open. Post a new one, or reopen one below.</p>,
        )}
        {closed.length > 0 ? part('Closed', closed) : null}
      </div>
    </Stack>
  );
}

/** Why nobody can apply yet, in the words used everywhere. */
function ReviewNote() {
  return (
    <p className={styles.notice} data-testid="waiting-for-review">
      <Icon name="clock" size="sm" />
      <span>
        <b>{IN_REVIEW.title}.</b> {IN_REVIEW.text}
      </span>
    </p>
  );
}

/** Applications of one role by stage, each the way to its people. */
function StageCounts({ role }: { role: CompanyRoleSummary }) {
  return (
    <ul className={styles.counts} aria-label={`Applications for ${role.title} by stage`}>
      {APPLICATION_STAGES.filter((stage) => role.counts[stage] > 0).map((stage) => (
        <li key={stage} data-stage={stage} data-testid={`count-${stage}`}>
          <Link href={`/hiring/applicants?role=${role.roleId}&stage=${stage}`}>
            <strong>{role.counts[stage].toLocaleString('en-IN')}</strong> {STAGE_LABEL[stage]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const experienceText = (min: number | null, max: number | null): string | null => {
  if (min !== null && max !== null)
    return min === max ? plural(min, 'year') : `${min} to ${max} years`;
  if (min !== null) return `${plural(min, 'year')} or more`;
  return max !== null ? `Up to ${plural(max, 'year')}` : null;
};

/** The ideas that wait for an answer, each the way to its application. */
const IDEAS_SHOWN = 3;
/** With fewer people than this the board alone says it. */
const FEW = 4;

function WaitingIdeas({ applicants }: { applicants: Applicant[] }) {
  const waiting = applicants.filter((item) => item.needs.length > 0).slice(0, IDEAS_SHOWN);
  if (applicants.length < FEW || waiting.length === 0) return null;
  return (
    <section className={styles.ideas} aria-label="Waiting for you" data-testid="role-ideas">
      <h2>Waiting for you</h2>
      <ul>
        {waiting.map((item) => {
          const [need] = item.needs;
          return (
            <li key={item.applicationId}>
              <p>
                <Link href={`/hiring/applications/${item.applicationId}`}>{item.idea}</Link>
              </p>
              <span>
                <Avatar name={item.candidateName} size="sm" />
                <b>{item.candidateName}</b>
                <em>{need ? NEED[need.kind].short : null}</em>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RoleBoard({ role, applicants }: { role: CompanyRoleDetail; applicants: Applicant[] }) {
  return (
    <Board
      label={`Applicants for ${role.title} by stage`}
      columns={APPLICATION_STAGES.map((stage) => {
        const people = applicants.filter((item) => item.stage === stage);
        return {
          key: stage,
          title: STAGE_LABEL[stage],
          count: role.counts[stage],
          isYours: people.some((item) => item.needs.length > 0),
          children: people.map((item) => (
            <BoardCard
              key={item.applicationId}
              data-testid="application-row"
              picture={<Avatar name={item.candidateName} size="sm" />}
              title={
                <Link href={`/hiring/applications/${item.applicationId}`}>
                  {item.candidateName}
                </Link>
              }
              lead={<BackgroundLine isCard background={item.background} />}
              detail={item.idea}
              foot={
                <>
                  <span>
                    <span className="visually-hidden">{CAME_BY[item.source]}, </span>
                    {formatDay(item.receivedAt)}
                  </span>
                  <StageMover isIcon {...item} current={item.stage} />
                </>
              }
            />
          )),
        };
      })}
    />
  );
}

/** Right after posting: that it worked, whether anybody can apply, and the link to send around. */
function Posted({
  isInReview,
  isLink,
  shareUrl,
}: {
  isInReview: boolean;
  isLink: boolean;
  shareUrl: string;
}) {
  return (
    <Card data-testid="role-posted">
      <div className={styles.posted} role="status">
        <span data-waiting={isInReview || undefined}>
          <Icon name={isInReview ? 'clock' : 'check'} />
        </span>
        <div>
          <h2>{isInReview ? 'Posted. Waiting for review' : 'Your role is live'}</h2>
          <p>
            {isInReview
              ? `${IN_REVIEW.title}. ${IN_REVIEW.text} The link to share is here once they can.`
              : isLink
                ? 'Candidates it fits find it in their jobs. They apply on your own page.'
                : 'Candidates it fits find it in their jobs. We email you when somebody applies.'}
          </p>
        </div>
      </div>
      {isInReview ? null : (
        <div className={styles.share}>
          <div>
            <b>Share it</b>
            <p>Whoever opens it sees the role and the pay first, then signs in to apply.</p>
          </div>
          <code>{shareUrl.replace(/^https?:\/\//, '')}</code>
          <CopyLink url={shareUrl} />
        </div>
      )}
    </Card>
  );
}

/** One role: what waits, the people by stage, then its facts and the words candidates read. */
export function RoleDetailView({
  role,
  applicants,
  now,
  isInReview,
  isJustPosted = false,
  shareUrl,
}: {
  role: CompanyRoleDetail;
  applicants: Applicant[];
  now: Date;
  isInReview: boolean;
  /** They come from the form: say that it worked, and what happens next. */
  isJustPosted?: boolean;
  /** Where a candidate reads it. */
  shareUrl: string;
}) {
  const { posted } = role;
  const step = stepFor(role, now, isInReview);
  const isWaiting = isInReview && role.isOpen;
  /** Posted here, and nobody can find it or apply until Rolish has looked at the company. */
  const isHeldBack = isWaiting && role.isEditable;
  // The skills and the experience stand beside it: the text is the one that was typed.
  const text = posted?.description ?? role.descriptionText;
  const facts: [string, string | null][] = [
    ['Place', role.places.join(', ') || null],
    ['Work', workText({ ...role, workMode: posted?.workMode }) || null],
    ['Published pay', publishedPay(role.pay) ?? 'None published'],
    [
      'Experience',
      posted ? experienceText(posted.experienceMinYears, posted.experienceMaxYears) : null,
    ],
    ['Listed for', openFor(role.listedAt, now)],
  ];
  return (
    <Stack>
      <PageHeader
        back={{ href: '/hiring/roles', label: 'Roles' }}
        title={role.title}
        subtitle={
          <span className={styles.state}>
            <Badge tone={!role.isOpen ? 'neutral' : isHeldBack ? 'amber' : 'green'}>
              {!role.isOpen ? 'Closed' : isHeldBack ? 'Waiting for review' : 'Open'}
            </Badge>
            {SOURCE_TEXT[role.source]}
          </span>
        }
        actions={
          role.isEditable ? (
            <>
              {role.isOpen && !isJustPosted && !isHeldBack ? <CopyLink url={shareUrl} /> : null}
              {role.isOpen ? (
                <ButtonLink href={`/hiring/roles/${role.roleId}/edit`}>
                  <Icon name="edit" size="sm" />
                  Edit
                </ButtonLink>
              ) : null}
              <RoleOpenButton
                roleId={role.roleId}
                isOpen={role.isOpen}
                title={role.title}
                inProgress={APPLICATION_STAGES.filter(
                  (stage) => !CLOSED_STAGES.includes(stage),
                ).reduce((sum, stage) => sum + role.counts[stage], 0)}
              />
            </>
          ) : undefined
        }
      />
      {isJustPosted && role.isEditable && role.isOpen ? (
        <Posted
          isInReview={isInReview}
          isLink={posted?.applyMethod === 'link'}
          shareUrl={shareUrl}
        />
      ) : null}
      {role.isEditable && role.isOpen && !isJustPosted ? <TipSlot id="role-found" /> : null}
      <WaitingIdeas applicants={applicants} />
      <section className={styles.part} data-testid="role-applications">
        <header className={styles.partHead}>
          <h2>
            Applicants <span>{role.total.toLocaleString('en-IN')}</span>
          </h2>
          <StageCounts role={role} />
        </header>
        {applicants.length === 0 ? (
          <Card>
            <EmptyState
              art="hiring"
              icon="people"
              title={isWaiting && !isJustPosted ? IN_REVIEW.title : 'Nobody has applied yet'}
              headingLevel={3}
              action={step ? <ButtonLink href={step.href}>{step.label}</ButtonLink> : undefined}
            >
              {!role.isOpen
                ? 'Reopen the role for candidates to find it again.'
                : !role.isEditable
                  ? 'Candidates can apply on Rolish only to a role you post here.'
                  : isWaiting
                    ? isJustPosted
                      ? 'Whoever applies shows here, with one idea for your team.'
                      : IN_REVIEW.text
                    : posted?.applyMethod === 'link'
                      ? 'Candidates apply on your own page, so those applications are not listed here.'
                      : `${role.hasPay ? '' : 'The role shows no pay. '}Candidates it fits find it in their jobs. We email you when somebody applies.`}
            </EmptyState>
          </Card>
        ) : (
          <RoleBoard role={role} applicants={applicants} />
        )}
        <OnlyNewest count={applicants.length} limit={APPLICANTS_SHOWN} what="applicants" />
      </section>
      <section className={styles.part}>
        <h2>What candidates read</h2>
        <dl className={styles.facts}>
          {facts.map(([name, value]) =>
            value ? (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <Card>
          <div className={styles.posting}>
            {/* Plain text from a job post: rendered as text, never as markup. */}
            <Clamp isLong={text.length > 300} isAlways={text.length > 1200}>
              <div className={styles.description} data-testid="role-description">
                {descriptionBlocks(text).map((block, index) =>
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
            </Clamp>
            <aside>
              {posted && posted.skills.length > 0 ? (
                <>
                  <h3>Skills</h3>
                  <ul className={styles.skills}>
                    {posted.skills.map((skill) => (
                      <li key={skill}>{skill}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              <h3>How candidates apply</h3>
              <p>{posted?.applyMethod === 'kaam' ? 'Through Rolish' : role.applyUrl}</p>
              {role.isEditable ? null : (
                <>
                  <h3>To change it</h3>
                  <p>Change it on your company’s job board and it updates here.</p>
                </>
              )}
            </aside>
          </div>
        </Card>
      </section>
    </Stack>
  );
}
