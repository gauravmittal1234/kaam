import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  Frame,
  Icon,
  PageHeader,
  Popover,
  Stack,
  TabRow,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { SUPPORT_EMAIL, writeToUs } from '@/lib/support';
import { Room, RoomItem, Rooms } from '@/modules/accounts/components';
import { formatDay, plural } from '../format';
import { IN_REVIEW } from '../types';
import type { RemovedColleague } from '../team';
import type { HiringAccount, TeamMember } from '../verify';
import {
  AddWebsite,
  AlertsSwitch,
  EditCompany,
  EditName,
  Invite,
  LeaveButton,
  LetColleagueBack,
  RemoveColleague,
  SeeAsCandidate,
  VerifyForm,
  type OwnFacts,
} from './CompanyControls';
import phone from '@/components/ui/phone.module.css';
import styles from './settings.module.css';

const PAGES = [
  { href: '/hiring/verify', label: 'Company' },
  { href: '/hiring/team', label: 'Team' },
  { href: '/hiring/account', label: 'Account' },
] as const;

type Standing = NonNullable<HiringAccount['company']>;

function StandingBadge({ isDeclined, isOnHold, isReviewed }: Standing) {
  if (isDeclined) return <Badge tone="red">Not accepted by Rolish</Badge>;
  if (isOnHold) return <Badge tone="amber">On hold</Badge>;
  return isReviewed ? (
    <Badge tone="green">Reviewed by Rolish</Badge>
  ) : (
    <Badge tone="amber">Not reviewed yet</Badge>
  );
}

/**
 * The company, its team and the person's own account: one place under one head, so that whose
 * page it is and whom they act for are never apart. The title comes first and the parts right
 * under it, with a company and without one.
 */
export function CompanyFrame({
  current,
  company = null,
  logo,
  actions,
  children,
  ...rest
}: {
  current: (typeof PAGES)[number]['href'];
  company?: Standing | null;
  logo?: string | null;
  /** Beside the company's name. */
  actions?: ReactNode;
  children: ReactNode;
  'data-testid'?: string;
}) {
  const parts = (
    <TabRow label="Company and account" current={current} className={styles.pages}>
      {PAGES.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={href === current ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </TabRow>
  );
  const Name = current === '/hiring/verify' ? 'h1' : 'p';
  return (
    <div className={styles.frame} data-testid={rest['data-testid']}>
      {/* On a phone the top bar names the place. */}
      {company ? (
        <div className={phone.foot}>
          <PageHeader title={PAGES.find(({ href }) => href === current)?.label ?? 'Company'} />
        </div>
      ) : null}
      {company ? (
        <Card className={styles.cover}>
          <div className={styles.band} aria-hidden="true" />
          <div className={styles.company} data-compact={Name === 'p' || undefined}>
            <CompanyMark name={company.name} size="xl" logo={logo} />
            <div>
              <Name className={styles.companyName}>{shownName(company.name)}</Name>
              <p className={styles.standing}>
                <StandingBadge {...company} />
                {company.domain ? <span>{company.domain}</span> : null}
              </p>
            </div>
            {actions ? <div className={styles.side}>{actions}</div> : null}
          </div>
          {parts}
        </Card>
      ) : (
        <>
          <PageHeader title={PAGES.find((page) => page.href === current)!.label} />
          {parts}
        </>
      )}
      <div className={styles.main}>{children}</div>
    </div>
  );
}

// --- the first visit ------------------------------------------------------------------

/**
 * Shown on every hiring screen until the person's work email is checked: the one thing to do,
 * beside what it leads to. With the account it is done right here, else a button leads to it.
 */
export function VerifyFirst({
  title,
  account,
  steps,
  children,
}: {
  title: string;
  account?: HiringAccount;
  /** The way to a first applicant, on the top edge of the card. */
  steps?: ReactNode;
  /** Under it: what comes after. */
  children?: ReactNode;
}) {
  const held = account?.held;
  const signIn = account?.pending ? null : (account?.signIn ?? null);
  return (
    <Stack>
      <PageHeader title={title} isInMenu />
      {held ? <Held {...held} /> : null}
      <Card>
        {steps ? <div className={styles.steps}>{steps}</div> : null}
        <div className={styles.welcome}>
          <div className={styles.start}>
            <div>
              <h2>{signIn ? 'Set up your hiring account' : 'Check your work email first'}</h2>
              <p>
                {signIn
                  ? 'Candidates see your name, your title and your company.'
                  : 'It shows that you work at the company. We email a one-time code to it.'}
              </p>
            </div>
            {account ? (
              <VerifyForm
                displayName={account.displayName ?? ''}
                jobTitle={account.jobTitle ?? ''}
                pendingEmail={account.pending?.email ?? null}
                signIn={signIn}
              />
            ) : (
              <ButtonLink href="/hiring/verify" variant="primary">
                Check my work email
              </ButtonLink>
            )}
            <ul className={styles.after}>
              {/* Where the steps are shown, they say it. */}
              {steps ? null : (
                <li>
                  <Icon name="briefcase" size="sm" />
                  Then post a role. Candidates it fits see it in their jobs.
                </li>
              )}
              <li>
                <Popover label="What “verified” means" icon="shield">
                  <p>Only this: the address was checked.</p>
                  <p>You then see applications for that company and no other.</p>
                </Popover>
              </li>
            </ul>
          </div>
          <figure className={`${styles.scene} ${phone.wide}`}>
            <figcaption>What an applicant sends you</figcaption>
            <div className={styles.sample}>
              <span className={styles.from}>
                <i>
                  <Icon name="idea" />
                </i>
                Written for your role and nobody else’s
              </span>
              <strong>One idea for your team, worked out</strong>
              <span className={styles.lines} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className={styles.papers}>
                <span>
                  <Icon name="file" size="sm" />
                  Case study
                </span>
                <span>
                  <Icon name="send" size="sm" />
                  Pitch
                </span>
                <span>
                  <Icon name="user" size="sm" />
                  Resume
                </span>
                <span>
                  <Icon name="mic" size="sm" />
                  Voice intro
                </span>
              </span>
            </div>
          </figure>
        </div>
      </Card>
      {children}
    </Stack>
  );
}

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

function Held({ name, domain, status }: NonNullable<HiringAccount['held']>) {
  return (
    <p
      className={styles.notice}
      data-tone={status === 'waiting' || status === 'refused' ? 'needs' : 'good'}
      role="status"
      data-testid="company-held"
    >
      <Icon name={status === 'waiting' ? 'clock' : 'info'} size="sm" />
      <span>{HELD_TEXT[status](name, domain)}</span>
    </p>
  );
}

// --- the company ----------------------------------------------------------------------

/** The company as candidates see it, and the person's own place in it. */
export function CompanyView({
  account,
  facts,
  own,
  logo,
  website,
  answers,
  team,
}: {
  account: HiringAccount;
  /** What Rolish has on file about the company, as candidates read it. */
  facts: { label: string; value: string }[];
  /** What the team may write and correct. Null while it may not act. */
  own: OwnFacts | null;
  logo?: string | null;
  /** The domain of its website, from which the logo is read. */
  website: string | null;
  /** How often it answers candidates, from its own module. Null while it may not act. */
  answers: ReactNode;
  team: TeamMember[];
}) {
  const { company, held, recheck } = account;
  if (!company) return <VerifyFirst title="Your work email" account={account} />;
  const isWaiting = !company.isReviewed && !company.isOnHold && !company.isDeclined;
  return (
    <CompanyFrame
      current="/hiring/verify"
      company={company}
      logo={logo}
      data-testid="verified-summary"
      actions={
        team.length > 0 || own ? (
          <>
            {team.length > 0 ? (
              <Link href="/hiring/team" className={styles.faces}>
                <span aria-hidden="true">
                  {team.slice(0, 3).map((member, index) => (
                    <Avatar key={index} name={member.name} />
                  ))}
                </span>
                {plural(team.length, 'person', 'people')}
              </Link>
            ) : null}
            {own ? (
              <SeeAsCandidate {...{ company, logo, website, facts }} about={own.about} />
            ) : null}
            {own ? <EditCompany facts={own} /> : null}
          </>
        ) : null
      }
    >
      {held ? <Held {...held} /> : null}
      {recheck?.isDueSoon ? (
        <Card data-testid="recheck">
          <div className={styles.again}>
            <div>
              <h2>Check your work email again by {formatDay(recheck.by)}</h2>
              <p className={phone.wide}>
                We ask every so often, so people who have left do not keep the candidates.
              </p>
            </div>
            <VerifyForm
              displayName={account.displayName ?? ''}
              jobTitle={account.jobTitle ?? ''}
              pendingEmail={account.pending?.email ?? null}
              email={account.workEmail ?? undefined}
            />
          </div>
        </Card>
      ) : null}
      {company.isOnHold || company.isDeclined ? (
        <Card data-testid="hold-steps">
          <ol className={styles.path}>
            <li aria-current="step">
              <b>
                {company.isDeclined ? 'We did not accept your company' : 'We check your company'}
              </b>
              {company.isDeclined
                ? 'Your open roles are closed. If you think this is wrong, ask us to look again.'
                : 'Nobody new can apply, and you cannot see applicants or post roles. Nothing is deleted.'}
            </li>
            <li>
              <b>Write to us</b>
              Use your work email. Say who you are, what the company does, and its website.
              <ButtonLink size="sm" href={writeToUs(`Company on Rolish: ${company.name}`)}>
                Write to {SUPPORT_EMAIL}
              </ButtonLink>
            </li>
            <li>
              <b>{company.isDeclined ? 'Or use another company' : 'Everything opens again'}</b>
              {company.isDeclined ? (
                <>
                  Leave this one on your Account page, then check your address there.
                  <ButtonLink size="sm" href="/hiring/account">
                    Open Account
                  </ButtonLink>
                </>
              ) : (
                'As soon as we are done, your roles and applicants are back as they were.'
              )}
            </li>
          </ol>
        </Card>
      ) : null}
      {isWaiting ? (
        <Card>
          <ol className={styles.path}>
            <li data-done>
              <b>Work email checked</b>
              You can post roles now. They are marked “Not reviewed by Rolish”.
            </li>
            <li aria-current="step">
              <b>{IN_REVIEW.title}</b>
              {IN_REVIEW.text}
            </li>
            <li>
              <b>Candidates can apply</b>
              Who applies then shows under Applicants.
            </li>
          </ol>
        </Card>
      ) : null}
      <Card>
        {own ? (
          <div className={styles.about} data-testid="company-about">
            <h2>What you do</h2>
            {own.about ? (
              <p>{own.about}</p>
            ) : (
              <p data-empty>
                Nothing written yet.
                <span className={phone.wide}>
                  {' '}
                  Two or three sentences tell a candidate who they would work for.
                </span>
              </p>
            )}
            {own.about && !company.isReviewed ? (
              <small>Candidates see this once your company is checked.</small>
            ) : null}
          </div>
        ) : null}
        {facts.length > 0 ? (
          <dl className={styles.facts}>
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {company.isOnHold ? null : (
          <CompanySite
            website={website}
            domain={company.domain}
            hasLogo={Boolean(logo)}
            isReviewed={company.isReviewed}
          />
        )}
      </Card>
      {answers}
    </CompanyFrame>
  );
}

/** The person's own part: how candidates and the team see them, how they sign in, the ways out. */
export function HiringAccountView({
  account,
  signInEmail,
  signOut,
  deletion,
  plan = null,
  areEmailsOn,
  logo,
}: {
  account: HiringAccount;
  /** The emails about waiting applicants and messages. */
  areEmailsOn: boolean;
  logo?: string | null;
  /** Where their sign-in codes go. */
  signInEmail: string;
  signOut: ReactNode;
  /** The way to delete their account. */
  deletion: ReactNode;
  /** What the company has and what is left. Null while there are no plans. */
  plan?: { text: string } | null;
}) {
  const { company, recheck } = account;
  const name = account.displayName ?? 'Name not given';
  const face = account.displayName ?? account.workEmail ?? '?';
  return (
    <CompanyFrame current="/hiring/account" company={company} logo={logo}>
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <section className={styles.proof}>
                <h2>
                  <Icon name="shield" />
                  Work email checked
                </h2>
                <p>
                  <b>{account.workEmail}</b>
                </p>
                <dl>
                  {account.verifiedAt ? (
                    <div>
                      <dt>Checked</dt>
                      <dd>{formatDay(account.verifiedAt)}</dd>
                    </div>
                  ) : null}
                  {recheck ? (
                    <div>
                      <dt>Check again by</dt>
                      <dd>{formatDay(recheck.by)}</dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            </Card>
            <Card>
              <section className={styles.proof}>
                <h2>
                  <Icon name="lock" />
                  Signing in
                </h2>
                <p>
                  We send a code to{' '}
                  {signInEmail === account.workEmail ? 'this address' : <b>{signInEmail}</b>} each
                  time. There is no password.
                </p>
                {signOut}
              </section>
            </Card>
            <Card id="emails">
              <section className={styles.proof}>
                <h2>
                  <Icon name="send" />
                  Emails
                </h2>
                <AlertsSwitch isOn={areEmailsOn} />
              </section>
            </Card>
            {plan ? (
              <Card>
                <section className={styles.proof}>
                  <h2>
                    <Icon name="rupee" />
                    Your team’s plan
                  </h2>
                  <p>{plan.text}</p>
                  <ButtonLink href="/hiring/plans">See it</ButtonLink>
                </section>
              </Card>
            ) : null}
          </>
        }
      >
        <Card className={styles.you}>
          <div className={styles.person}>
            <Avatar name={face} size="xl" />
            <div>
              <h1>
                <span className="visually-hidden">Your account: </span>
                {name}
              </h1>
              <p>{account.jobTitle ?? 'Job title not given'}</p>
            </div>
            <EditName fullName={account.displayName ?? ''} jobTitle={account.jobTitle ?? ''} />
          </div>
          <section className={styles.seenAs} aria-label="How a candidate sees you">
            <h2>How a candidate sees you</h2>
            <div className={styles.letter}>
              <Avatar name={face} />
              <div>
                <p>
                  <b>{account.displayName ?? 'Hiring team'}</b>
                  {company ? <span>{shownName(company.name)}</span> : null}
                </p>
                <p className={styles.bubble}>Hello, could you talk to us on Thursday?</p>
              </div>
            </div>
            <p className={styles.never}>
              <Badge>Example</Badge>
              They never see your team’s notes.
            </p>
          </section>
        </Card>
      </Frame>
      <section className={styles.ways} aria-label="Leaving">
        <div className={styles.leave}>
          <div>
            <h2>Leave {company?.name ?? 'this company'}</h2>
            <p>
              You stop acting for it. If nobody verified is left, its roles posted on Rolish are
              closed.
            </p>
          </div>
          <LeaveButton companyName={company?.name ?? 'this company'} />
        </div>
        <div className={styles.leave} data-testid="delete-account">
          <div>
            <h2>Delete my account</h2>
            <p>You see what goes and what stays before anything happens.</p>
          </div>
          {deletion}
        </div>
      </section>
    </CompanyFrame>
  );
}

/** Its website and logo: what is there, what is missing and where a logo comes from. */
function CompanySite({
  website,
  domain,
  hasLogo,
  isReviewed,
}: {
  website: string | null;
  domain: string | null;
  hasLogo: boolean;
  isReviewed: boolean;
}) {
  if (!website && !domain) return null;
  return (
    <div className={styles.site} data-testid="company-website">
      <div>
        <h2>{website ? 'Website and logo' : 'Add your website and logo'}</h2>
        <p>
          {website ? <b>{website}</b> : null}
          {website ? '. ' : null}
          {hasLogo
            ? 'The logo candidates see was read from there.'
            : `Rolish reads your logo from your website${isReviewed ? '' : ' once your company is checked'}.`}
          {hasLogo ? null : (
            <span className={phone.wide}>
              {' '}
              Until one is found, candidates see the first letter of your name.
            </span>
          )}
        </p>
      </div>
      {!website && domain ? <AddWebsite domain={domain} /> : null}
    </div>
  );
}

// --- team -----------------------------------------------------------------------------

/** Who can read what. There is one kind of member, so this is the whole of it. */
function WhoSeesWhat({ companyName }: { companyName: string }) {
  return (
    <section className={styles.who}>
      <h2>Who sees what</h2>
      <p>Everybody at {shownName(companyName)} can do the same. No other company sees any of it.</p>
      <Rooms isEven>
        <Room door="shut" title="Only you" text="Not even your own team.">
          <RoomItem icon="star" title="Scores you have not handed in" />
        </Room>
        <Room door="ajar" title="You and your team" text="The candidate never sees these.">
          <RoomItem icon="text" title="Notes about an applicant" />
          <RoomItem
            icon="star"
            title="Scores you handed in"
            note="A colleague sees them after handing in their own"
          />
        </Room>
        <Room
          door="open"
          title="Your team and the candidate"
          text="Both sides read the same words."
        >
          <RoomItem icon="chat" title="Messages, interview times and offers" />
        </Room>
        <Room door="shut" title="The candidate alone" text="Nobody on your team sees this.">
          <RoomItem icon="rupee" title="What they earn or hope to earn" />
        </Room>
      </Rooms>
    </section>
  );
}

export function TeamView({
  company,
  logo,
  companyName,
  domain,
  team,
  removed,
  joinUrl,
}: {
  company?: Standing | null;
  logo?: string | null;
  companyName: string;
  domain: string | null;
  team: TeamMember[];
  /** Taken off by a colleague, and not let back. */
  removed: RemovedColleague[];
  /** Where a colleague signs up. */
  joinUrl: string;
}) {
  const isAlone = team.length === 1;
  const invite = (
    <Invite companyName={companyName} domain={domain} joinUrl={joinUrl} isAlone={isAlone} />
  );
  return (
    <CompanyFrame current="/hiring/team" company={company} logo={logo}>
      <PageHeader
        title="Team"
        subtitle={`Everyone here can post roles and see applications for ${shownName(companyName)}.`}
      />
      {isAlone ? invite : null}
      <Card>
        <ul className={styles.team} data-testid="team-list" aria-label="Team">
          {team.map((member) => (
            <li key={member.userId}>
              <Avatar name={member.name} size="lg" />
              <div>
                <p className={styles.mate}>
                  <b>{member.name}</b>
                  {member.isYou ? <Badge>You</Badge> : null}
                </p>
                <p>{member.jobTitle || 'No job title given'}</p>
              </div>
              <div className={styles.did}>
                {member.openRoles > 0 ? (
                  <p>
                    Hiring for {member.roleTitles.join(', ')}
                    {member.openRoles > member.roleTitles.length
                      ? ` and ${member.openRoles - member.roleTitles.length} more`
                      : null}
                  </p>
                ) : null}
                <p>
                  {[
                    member.cardsIn > 0 ? plural(member.cardsIn, 'scorecard') : null,
                    member.invitesOut > 0 ? plural(member.invitesOut, 'invitation') : null,
                  ]
                    .filter(Boolean)
                    .join(', ') || (member.openRoles > 0 ? null : 'Nothing done yet')}
                </p>
              </div>
              <div className={styles.end}>
                <p className={styles.checked}>
                  <Icon name="shield" size="sm" />
                  {member.checkedAt ? `Checked ${formatDay(member.checkedAt)}` : 'Not known'}
                </p>
                {member.isYou || !company || company.isOnHold || company.isDeclined ? null : (
                  <RemoveColleague userId={member.userId} name={member.name} />
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {removed.length > 0 ? (
        <Card>
          <section className={styles.off} data-testid="team-removed">
            <h2>Taken off the team</h2>
            <ul>
              {removed.map(({ userId, name, removedAt }) => (
                <li key={userId}>
                  <p>
                    <b>{name}</b> {formatDay(removedAt)}
                  </p>
                  <LetColleagueBack userId={userId} name={name} />
                </li>
              ))}
            </ul>
          </section>
        </Card>
      ) : null}
      {isAlone ? null : invite}
      <WhoSeesWhat companyName={companyName} />
    </CompanyFrame>
  );
}
