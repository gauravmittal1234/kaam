import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink, Card, Frame, Icon, PageHeader, Stack } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { ApplicationDetail } from '../applications';
import { backgroundOf, backgroundText } from '../background';
import { APPLICATION_STAGES } from '../constants';
import { formatDay } from '../format';
import type { HiringHome } from '../inbox';
import type { CompanyRoleSummary } from '../roles';
import { backedClaims, figureOf, headlineOf, ideaOf, openingOf } from '../sent-text';
import { IN_REVIEW, STAGE_LABEL } from '../types';
import type { HiringAccount } from '../verify';
import phone from '@/components/ui/phone.module.css';
import styles from './home.module.css';
import { PostRole } from './PostRole';
import { SampleCard } from './SampleApplication';
import { PostFirstRole, RoleDrafts } from './RoleDrafts';
import { busiestFirst, RolesTable } from './RoleViews';
import { Triage, type ToRead } from './Triage';

const ROLES_SHOWN = 5;

/** What the home shows of an applicant: their own words, cut to what is read in a minute. */
function toRead(application: ApplicationDetail): ToRead {
  const { applicationId, candidateName, roleTitle, hasVoiceIntro } = application;
  const claims = backedClaims(application);
  const figure = figureOf(claims);
  return {
    applicationId,
    candidateName,
    roleTitle,
    hasVoiceIntro,
    headline: headlineOf(application.resumeBody, candidateName),
    background: backgroundText(backgroundOf(application.resumeBody)),
    idea: ideaOf(application),
    opening: openingOf(application.caseStudyBody),
    figure,
    claims: claims
      .map(({ claim }) => claim)
      .filter((claim) => claim !== figure?.claim)
      .slice(0, figure ? 1 : 2),
  };
}

export function HiringHomeView({
  account,
  person,
  home,
  applications,
  arrivals,
  now,
  aside,
  guide,
}: {
  account: HiringAccount;
  /** Whose drafts this browser may show. */
  person: number;
  home: HiringHome;
  /** The new applications at the front of the line, in full. */
  applications: ApplicationDetail[];
  arrivals: Map<number, number[]>;
  now: Date;
  /** Cards for the side from other modules: coming interviews. */
  aside?: ReactNode;
  /**
   * The way to the first answer, for a team that is new. Open, it is the one thing to do. As a
   * line it stands under the applicants who wait. Done, it is said once, above everything.
   */
  guide?: { content: ReactNode; place: 'open' | 'line' | 'done' };
}) {
  const { company, recheck } = account;
  if (home.roles.length === 0) {
    return <FirstRole account={account} person={person} guide={guide?.content} />;
  }
  const open = home.roles.filter((role) => role.isOpen);
  const isWaiting = company !== null && !company.isReviewed;
  const header = <PageHeader title={shownName(company?.name ?? 'Hiring')} actions={<PostRole />} />;
  const content = (
    <>
      {company && recheck?.isDueSoon ? (
        <div className={styles.strip} data-needs data-testid="recheck-due">
          <Icon name="shield" />
          <p>
            <b>Check your work email again by {formatDay(recheck.by)}.</b> After that you stop
            acting for {shownName(company.name)} until you do.
          </p>
          <ButtonLink href="/hiring/verify" size="sm">
            Check it now
          </ButtonLink>
        </div>
      ) : null}
      {isWaiting && guide?.place !== 'open' ? <InReview /> : null}
      {/* A company in review has no applicants yet: the strip above says why. */}
      {home.attention.length > 0 || (!isWaiting && guide?.place !== 'open') ? (
        <Triage waiting={home.attention} reads={applications.map(toRead)} />
      ) : null}
      {guide?.place === 'line' ? guide.content : null}
      <RoleDrafts person={person} />
      <section className={styles.roles} data-testid="home-roles">
        <header>
          <h2>Open roles</h2>
          <ButtonLink href="/hiring/roles" variant="ghost" size="sm">
            <span className={phone.wide}>
              {home.roles.length === 1 ? 'See your role' : `All ${home.roles.length} roles`}
            </span>
            <span className={phone.phone}>All</span>
          </ButtonLink>
        </header>
        <Card>
          {open.length > 0 ? (
            <RolesTable
              caption="Open roles"
              roles={busiestFirst(open).slice(0, ROLES_SHOWN)}
              arrivals={arrivals}
              now={now}
              isPlaceUnder
              isInReview={isWaiting}
            />
          ) : (
            <p className={styles.none}>No role is open. Post a new one, or reopen a closed one.</p>
          )}
        </Card>
      </section>
    </>
  );
  // Nobody has applied, so there is nothing for the side.
  if (guide?.place === 'open') {
    return (
      <Stack>
        {header}
        {isWaiting ? <InReview /> : null}
        {guide.content}
        {aside}
        {content}
      </Stack>
    );
  }
  return (
    <Frame
      kind="rail"
      right={
        <>
          {aside}
          <Pipeline roles={home.roles} />
        </>
      }
    >
      {header}
      {guide?.place === 'done' ? guide.content : null}
      {content}
    </Frame>
  );
}

/** Rolish has not looked at the company yet: what that means, and nothing to do. */
function InReview({ hasNoRole }: { hasNoRole?: boolean }) {
  return (
    <div className={styles.strip} data-review data-testid="waiting-for-review">
      <Icon name="clock" />
      <p>
        <b>{IN_REVIEW.title}.</b> {IN_REVIEW.text}
        {hasNoRole ? ` ${IN_REVIEW.meanwhile}` : null}
      </p>
    </div>
  );
}

/** Verified, and nothing posted yet: one sentence to fill in is all that is left. */
function FirstRole({
  account,
  person,
  guide,
}: {
  account: HiringAccount;
  person: number;
  guide?: ReactNode;
}) {
  const { company } = account;
  if (guide) {
    return (
      <Stack>
        <PageHeader title={shownName(company?.name ?? 'Hiring')} />
        {company && !company.isReviewed ? <InReview hasNoRole /> : null}
        <RoleDrafts person={person} isMain />
        {guide}
      </Stack>
    );
  }
  return (
    <Frame kind="single">
      <PageHeader title={shownName(company?.name ?? 'Hiring')} />
      {company && !company.isReviewed ? <InReview hasNoRole /> : null}
      <RoleDrafts person={person} isMain />
      <Card data-testid="home-roles">
        <div className={styles.first}>
          <p className={styles.done}>
            <Icon name="check" size="sm" />
            Work email checked
          </p>
          <h2>Who do you need?</h2>
          <p className={styles.sentence}>
            I need a <span>role</span>, working from <span>place</span>, with <span>years</span>{' '}
            behind them.
          </p>
          <PostFirstRole person={person} />
        </div>
      </Card>
      <SampleCard />
    </Frame>
  );
}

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
    <Card className={styles.pipelineCard} data-testid="home-pipeline">
      <div className={styles.pipeline}>
        <h2>
          Everyone who applied <b>{total.toLocaleString('en-IN')}</b>
        </h2>
        <ul>
          {stages.map(({ stage, count }) => {
            const inside = (
              <>
                <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                  <rect width={Math.round((100 * count) / most)} height="40" />
                </svg>
                <span>{STAGE_LABEL[stage]}</span>
                <b>{count.toLocaleString('en-IN')}</b>
              </>
            );
            return (
              <li key={stage} data-stage={stage}>
                {count > 0 ? (
                  <Link href={`/hiring/applicants?stage=${stage}`}>{inside}</Link>
                ) : (
                  <span>{inside}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
