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
  Tucked,
  TipSlot,
  type Column,
} from '@/components/ui';
import { placesText } from '@/lib/places-text';
import { descriptionBlocks } from '@/lib/description-blocks';
import { workText } from '@/lib/engagement';
import { APPLICATION_STAGES } from '../constants';
import { formatDay, plural, publishedPay, SOURCE_TEXT as CAME_BY } from '../format';
import type { Applicant } from '../inbox';
import type { CompanyRoleDetail, CompanyRoleSummary } from '../roles';
import { APPLICANTS_SHOWN, CLOSED_STAGES, IN_REVIEW, STAGE_LABEL } from '../types';
import type { RoleCriteria } from '../scorecards';
import phone from '@/components/ui/phone.module.css';
import { CriteriaButton } from './CriteriaEditor';
import { Clamp } from './Clamp';
import { BackgroundLine } from './BackgroundLine';
import { CopyLink, RoleOpenButton, StageMover } from './HiringControls';
import { NEED } from './needs';
import { PostRole } from './PostRole';
import { NoRoles, RoleDrafts } from './RoleDrafts';
import { OnlyNewest } from './parts';
import home from './home.module.css';
import styles from './roles.module.css';

const SOURCE_TEXT = {
  kaam: 'Posted on Rolish',
  feed: 'From your public job board',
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
const QUIET_DAYS = 3;

/**
 * What to do about an open role nobody came for, only when there is a reason to: it shows no
 * pay, or it has been open for three days. While Rolish checks the company there is nothing to do. A
 * role from a job board is changed there.
 */
function stepFor(role: CompanyRoleSummary, now: Date, isInReview: boolean) {
  if (!role.isOpen || isInReview) return null;
  if (!role.isEditable) {
    return {
      href: `/hiring/roles/new?from=${role.roleId}`,
      label: 'Post it on Rolish to take applications',
      short: 'Post on Rolish',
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
      {isShort ? (
        step.short
      ) : (
        <>
          <span className={phone.wide}>{step.label}</span>
          <span className={phone.phone}>{step.short}</span>
        </>
      )}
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
            <span className={styles.placeUnder}>
              {' '}
              {placesText(role.places) || 'No place given'}
            </span>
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
          {placesText(role.places) || 'Not given'}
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

const none = Object.fromEntries(
  APPLICATION_STAGES.map((stage) => [stage, 0]),
) as CompanyRoleSummary['counts'];
const sampleRole = (
  roleId: number,
  title: string,
  place: string,
  days: number,
  counts: Partial<CompanyRoleSummary['counts']>,
  now: Date,
): CompanyRoleSummary => ({
  roleId,
  title,
  source: 'kaam',
  isOpen: true,
  isEditable: true,
  places: [place],
  listedAt: new Date(now.getTime() - days * DAY_MS),
  counts: { ...none, ...counts },
  total: Object.values(counts).reduce((sum, count) => sum + count, 0),
  hasPay: true,
});
/** Made up, for the page before the first role. Never in a count or in the database. */
const SAMPLE_ROLES = (now: Date) => [
  sampleRole(1, 'Product Designer', 'Pune', 6, { new: 3, shortlisted: 2, interview: 1 }, now),
  sampleRole(2, 'Backend Engineer', 'Bengaluru', 12, { new: 1, interview: 2, offer: 1 }, now),
];
const SAMPLE_ARRIVALS = new Map([
  [1, [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 2]],
  [2, [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1]],
]);

/** Everybody who applied to any role, as the list behind each count has them: how many stand at each stage, and who waits. */
function Everyone({ roles }: { roles: CompanyRoleSummary[] }) {
  const sum = (stage: (typeof APPLICATION_STAGES)[number]) =>
    roles.reduce((total, role) => total + role.counts[stage], 0);
  const stages = APPLICATION_STAGES.filter((stage) => stage !== 'not_moving_forward').map(
    (stage) => ({ stage, count: sum(stage) }),
  );
  const most = Math.max(...stages.map(({ count }) => count));
  if (most === 0) return null;
  const waiting = sum('new');
  return (
    <Card className={styles.everyone} data-testid="roles-everyone">
      <div>
        <h2>
          {waiting > 0
            ? `${plural(waiting, 'person', 'people')} to read`
            : 'You have read everybody'}
        </h2>
        <p className={phone.wide}>
          {waiting > 0
            ? `Across ${plural(roles.filter((role) => role.counts.new > 0).length, 'role')}. Each waits for an answer from your team.`
            : 'Nobody waits for a first answer.'}
        </p>
        {waiting > 0 ? (
          <ButtonLink className={phone.wide} href="/hiring/applicants?stage=new">
            Read them
          </ButtonLink>
        ) : (
          <ButtonLink href="/hiring/people">Find more people</ButtonLink>
        )}
      </div>
      <ol>
        {stages.map(({ stage, count }) => (
          <li key={stage}>
            <Link href={`/hiring/applicants?stage=${stage}`} data-none={count === 0 || undefined}>
              <b>{count.toLocaleString('en-IN')}</b>
              <svg viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
                <rect
                  data-stage={stage}
                  y={100 - Math.max(3, (count / most) * 100)}
                  width="10"
                  height={Math.max(3, (count / most) * 100)}
                />
              </svg>
              <span>{STAGE_LABEL[stage]}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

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
        <NoRoles
          person={person}
          example={
            <Card>
              <RolesTable
                roles={SAMPLE_ROLES(now)}
                arrivals={SAMPLE_ARRIVALS}
                caption="Example roles"
                now={now}
              />
            </Card>
          }
        />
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
      <PageHeader title="Roles" actions={<PostRole variant="primary" />} />
      {isInReview ? <ReviewNote /> : <Everyone roles={roles} />}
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
    <div className={home.strip} data-review data-testid="waiting-for-review">
      <Icon name="clock" />
      <p>
        <b>{IN_REVIEW.title}.</b> {IN_REVIEW.text}
      </p>
    </div>
  );
}

const experienceText = (min: number | null, max: number | null): string | null => {
  if (min !== null && max !== null)
    return min === max ? plural(min, 'year') : `${min} to ${max} years`;
  if (min !== null) return `${plural(min, 'year')} or more`;
  return max !== null ? `Up to ${plural(max, 'year')}` : null;
};

/** In one column. The rest are one press away, so that the page does not end far below them. */
const CARDS_SHOWN = 6;

/** Everybody for the role once: by stage, whoever waits first, with what they wait for. */
function RoleBoard({ role, applicants }: { role: CompanyRoleDetail; applicants: Applicant[] }) {
  return (
    <Board
      isListOnPhone
      label={`Applicants for ${role.title} by stage`}
      columns={APPLICATION_STAGES.map((stage) => {
        const people = applicants.filter((item) => item.stage === stage);
        return {
          key: stage,
          title: STAGE_LABEL[stage],
          count: role.counts[stage],
          isYours: people.some((item) => item.needs.length > 0),
          children: (
            <>
              {people.slice(0, CARDS_SHOWN).map((item) => {
                const [need] = item.needs;
                return (
                  <BoardCard
                    key={item.applicationId}
                    data-testid="application-row"
                    picture={<Avatar name={item.candidateName} size="sm" />}
                    title={
                      <Link href={`/hiring/applications/${item.applicationId}`}>
                        {item.candidateName}
                      </Link>
                    }
                    lead={
                      <div className={phone.wide}>
                        <BackgroundLine isCard background={item.background} />
                      </div>
                    }
                    detail={item.idea}
                    foot={
                      <>
                        <span>
                          <span className="visually-hidden">{CAME_BY[item.source]}, </span>
                          {need && need.kind !== 'new_application' ? (
                            <strong>{NEED[need.kind].short}</strong>
                          ) : (
                            formatDay(item.receivedAt)
                          )}
                        </span>
                        <span className={phone.wide}>
                          <StageMover isIcon {...item} current={item.stage} />
                        </span>
                      </>
                    }
                  />
                );
              })}
              {role.counts[stage] > CARDS_SHOWN ? (
                <li className={styles.allOf}>
                  <Link href={`/hiring/applicants?role=${role.roleId}&stage=${stage}`}>
                    All {role.counts[stage].toLocaleString('en-IN')}
                    <span className="visually-hidden">: {STAGE_LABEL[stage]}</span>
                  </Link>
                </li>
              ) : null}
            </>
          ),
        };
      })}
    />
  );
}

/** Right after posting: one line that it worked, or what it waits for. */
function Posted({ isInReview, isLink }: { isInReview: boolean; isLink: boolean }) {
  if (!isInReview) {
    return (
      <p className={styles.live} role="status" data-testid="role-posted">
        <Icon name="check" />
        <span>
          <b>Your role is live.</b>{' '}
          <span>
            {isLink ? 'Candidates apply on your own page.' : 'We email you when somebody applies.'}
          </span>
        </span>
      </p>
    );
  }
  return (
    <Card data-testid="role-posted">
      <div className={styles.posted} role="status">
        <span>
          <Icon name="clock" />
        </span>
        <div>
          <h2>Posted. Waiting for review</h2>
          <p>
            {IN_REVIEW.title}. {IN_REVIEW.text} The link to share is here once they can.
          </p>
        </div>
      </div>
    </Card>
  );
}

/** What the team looks for in this role: the lines of everybody's scorecard. */
function LookFor({
  roleId,
  lookFor,
  left,
  usedUp,
}: {
  roleId: number;
  lookFor: RoleCriteria;
  left?: ReactNode;
  usedUp?: ReactNode;
}) {
  const { criteria, isLocked } = lookFor;
  return (
    <section className={styles.part} data-testid="look-for">
      <header className={styles.partHead}>
        <h2>What you look for</h2>
        {criteria.length > 0 && !isLocked ? (
          <CriteriaButton roleId={roleId} criteria={criteria} variant="ghost" />
        ) : null}
      </header>
      {criteria.length === 0 && usedUp ? (
        usedUp
      ) : (
        <Card>
          {criteria.length > 0 ? (
            <>
              <ol className={styles.lookFor}>
                {criteria.map(({ id, name, hint }) => (
                  <li key={id}>
                    <b>{name}</b>
                    {hint ? <span>{hint}</span> : null}
                  </li>
                ))}
              </ol>
              <p className={styles.lookNote}>
                {isLocked
                  ? 'Somebody has scored with these, so they stay as they are.'
                  : 'Each of you scores applicants on these, alone first. Candidates never see them.'}
              </p>
            </>
          ) : (
            <div className={styles.lookStart}>
              <div>
                <h3 className={phone.wide}>Agree on it before the first interview</h3>
                <p className={phone.phone}>Score everybody on the same things.</p>
                <p className={phone.wide}>
                  Three to six things this role needs. Everybody scores the same ones on their own,
                  and then you see where you agree. Candidates never see them.
                </p>
              </div>
              <div className={styles.lookGo}>
                <CriteriaButton roleId={roleId} criteria={[]} />
                {left}
              </div>
            </div>
          )}
        </Card>
      )}
    </section>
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
  share = null,
  lookFor,
  scorecardLeft,
  scorecardsUsedUp,
}: {
  role: CompanyRoleDetail;
  applicants: Applicant[];
  now: Date;
  isInReview: boolean;
  /** They come from the form: say that it worked, and what happens next. */
  isJustPosted?: boolean;
  /** Where a candidate reads it. */
  shareUrl: string;
  /** The part to share it with, while anybody can apply. */
  share?: ReactNode;
  /** What the team agreed to look for. */
  lookFor: RoleCriteria;
  /** How many more roles can have a scorecard, where that is counted. */
  scorecardLeft?: ReactNode;
  /** Shown instead of starting one when none is left. */
  scorecardsUsedUp?: ReactNode;
}) {
  const { posted } = role;
  const step = stepFor(role, now, isInReview);
  const isWaiting = isInReview && role.isOpen;
  /** Posted here, and nobody can find it or apply until Rolish has looked at the company. */
  const isHeldBack = isWaiting && role.isEditable;
  // The skills and the experience stand beside it: the text is the one that was typed.
  const text = posted?.description ?? role.descriptionText;
  const facts: [string, string | null][] = [
    ['Place', placesText(role.places) || null],
    ['Work', workText({ ...role, workMode: posted?.workMode }) || null],
    ['Published pay', publishedPay(role.pay) ?? 'None published'],
    [
      'Experience',
      posted ? experienceText(posted.experienceMinYears, posted.experienceMaxYears) : null,
    ],
    ['Listed for', openFor(role.listedAt, now)],
  ];
  const copyButton = (
    <ButtonLink href={`/hiring/roles/new?from=${role.roleId}`} variant="quiet">
      <Icon name="copy" size="sm" />
      Post a copy
    </ButtonLink>
  );
  const openButton = (
    <RoleOpenButton
      roleId={role.roleId}
      isOpen={role.isOpen}
      title={role.title}
      inProgress={APPLICATION_STAGES.filter((stage) => !CLOSED_STAGES.includes(stage)).reduce(
        (sum, stage) => sum + role.counts[stage],
        0,
      )}
    />
  );
  return (
    <Stack>
      <PageHeader
        isRecord
        back={{ href: '/hiring/roles', label: 'Roles' }}
        title={role.title}
        subtitle={
          <span className={styles.state}>
            <Badge tone={!role.isOpen ? 'neutral' : isHeldBack ? 'amber' : 'green'}>
              {!role.isOpen ? 'Closed' : isHeldBack ? 'Waiting for review' : 'Open'}
            </Badge>
            {role.source === 'sample' ? <Badge>Example</Badge> : SOURCE_TEXT[role.source]}
          </span>
        }
        actions={
          !role.isEditable ? undefined : role.isOpen ? (
            <Tucked label="Edit or close this role">
              {!share && !isJustPosted && !isHeldBack ? <CopyLink url={shareUrl} /> : null}
              <ButtonLink href={`/hiring/roles/${role.roleId}/edit`}>
                <Icon name="edit" size="sm" />
                Edit
              </ButtonLink>
              {copyButton}
              {openButton}
            </Tucked>
          ) : (
            <>
              {copyButton}
              {openButton}
            </>
          )
        }
      />
      {isJustPosted && role.isEditable && role.isOpen ? (
        <Posted isInReview={isInReview} isLink={posted?.applyMethod === 'link'} />
      ) : null}
      {role.isEditable && role.isOpen && !isJustPosted ? <TipSlot id="role-found" /> : null}
      {/* With nobody there yet, this is what to do. Later the people come first. */}
      {role.total === 0 ? share : null}
      <section className={styles.part} data-testid="role-applications">
        <header className={styles.partHead}>
          <h2>
            Applicants <span>{role.total.toLocaleString('en-IN')}</span>
          </h2>
          {role.total > 0 ? (
            <ButtonLink href={`/hiring/applicants?role=${role.roleId}`} variant="ghost" size="sm">
              <span className={phone.wide}>Read them one by one</span>
              <span className={phone.phone}>All</span>
            </ButtonLink>
          ) : null}
        </header>
        {applicants.length === 0 ? (
          <Card>
            <EmptyState
              art="hiring"
              icon="people"
              title={isWaiting && !isJustPosted ? IN_REVIEW.title : 'Nobody has applied yet'}
              headingLevel={3}
              action={
                step ? (
                  <ButtonLink href={step.href} aria-label={`${step.label}: ${role.title}`}>
                    <span className={phone.wide}>{step.label}</span>
                    <span className={phone.phone}>{step.short}</span>
                  </ButtonLink>
                ) : undefined
              }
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
      {role.total === 0 ? null : share}
      <LookFor
        roleId={role.roleId}
        lookFor={lookFor}
        left={scorecardLeft}
        usedUp={scorecardsUsedUp}
      />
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
              {posted && posted.questions.length > 0 ? (
                <>
                  <h3>What you ask them</h3>
                  <ol className={styles.asked} data-testid="role-asks">
                    {posted.questions.map((question) => (
                      <li key={question.id}>{question.prompt}</li>
                    ))}
                  </ol>
                </>
              ) : null}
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
