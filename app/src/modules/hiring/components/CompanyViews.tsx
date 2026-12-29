import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  PageHeader,
  Popover,
  Stack,
  TabRow,
  type IconName,
} from '@/components/ui';
import { formatDay, plural } from '../format';
import { IN_REVIEW } from '../types';
import type { HiringAccount, TeamMember } from '../verify';
import {
  AddWebsite,
  EditCompany,
  EditName,
  Invite,
  LeaveButton,
  VerifyForm,
  type OwnFacts,
} from './CompanyControls';
import styles from './settings.module.css';

const PAGES = [
  { href: '/hiring/verify', label: 'Company', icon: 'briefcase' },
  { href: '/hiring/team', label: 'Team', icon: 'people' },
  { href: '/hiring/account', label: 'Your account', icon: 'user' },
] as const satisfies { href: string; label: string; icon: IconName }[];

/** The company, its team and the person's own account: one place, with a list at the side. */
export function CompanyFrame({
  current,
  children,
}: {
  current: (typeof PAGES)[number]['href'];
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <TabRow label="Company and account" current={current} className={styles.pages}>
        {PAGES.map(({ href, label, icon }) => (
          <Link key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            <Icon name={icon} size="sm" />
            {label}
          </Link>
        ))}
      </TabRow>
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
  children,
}: {
  title: string;
  account?: HiringAccount;
  /** Under it: what comes after. */
  children?: ReactNode;
}) {
  const held = account?.held;
  const signIn = account?.pending ? null : (account?.signIn ?? null);
  return (
    <Stack>
      <PageHeader title={title} />
      {held ? <Held {...held} /> : null}
      <Card>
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
              {children ? null : (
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
          <figure className={styles.scene}>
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
    <CompanyFrame current="/hiring/verify">
      {held ? <Held {...held} /> : null}
      {recheck?.isDueSoon ? (
        <Card data-testid="recheck">
          <div className={styles.again}>
            <div>
              <h2>Check your work email again by {formatDay(recheck.by)}</h2>
              <p>We ask every so often, so people who have left do not keep the candidates.</p>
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
      <div className={styles.main} data-testid="verified-summary">
        <Card className={styles.cover}>
          <div className={styles.band} aria-hidden="true" />
          <div className={styles.company}>
            <CompanyMark name={company.name} size="xl" logo={logo} />
            <div>
              <h1>{company.name}</h1>
              <p>
                <StandingBadge {...company} />
                {company.domain ? <span>{company.domain}</span> : null}
              </p>
            </div>
            <div className={styles.side}>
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
              {own ? <EditCompany facts={own} /> : null}
            </div>
          </div>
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
          {own ? (
            <div className={styles.site} data-testid="company-about">
              <div>
                <h2>What you do</h2>
                <p>
                  {own.about ??
                    'Nothing written yet. Two or three sentences tell a candidate who they would work for.'}
                  {own.about && !company.isReviewed
                    ? ' Candidates see this once your company is checked.'
                    : null}
                </p>
              </div>
            </div>
          ) : null}
          {company.isOnHold ? null : (
            <CompanySite
              website={website}
              domain={company.domain}
              hasLogo={Boolean(logo)}
              isReviewed={company.isReviewed}
            />
          )}
          {isWaiting ? (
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
          ) : null}
        </Card>
        {answers}
      </div>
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
}: {
  account: HiringAccount;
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
  return (
    <CompanyFrame current="/hiring/account">
      <PageHeader title="Your account" />
      <Card>
        <div className={styles.you}>
          <Avatar name={account.displayName ?? account.workEmail ?? '?'} size="lg" />
          <div>
            <h2>{name}</h2>
            <p className={styles.quiet}>
              {account.jobTitle ?? 'Job title not given'}
              {company ? `, ${company.name}` : null}
            </p>
          </div>
          <EditName fullName={account.displayName ?? ''} jobTitle={account.jobTitle ?? ''} />
        </div>
        <section className={styles.seen} aria-label="How others see you">
          <div>
            <h3>When you write to a candidate</h3>
            <div className={styles.bubble}>
              <p>
                <b>{account.displayName ?? 'Hiring team'}</b>
                {company ? <span>{company.name}</span> : null}
              </p>
              <p>Hello, could you talk to us on Thursday?</p>
              <small>An example. They never see your team’s notes.</small>
            </div>
          </div>
          <div>
            <h3>On your team’s page</h3>
            <div className={styles.mate}>
              <Avatar name={account.displayName ?? account.workEmail ?? '?'} />
              <p>
                <b>{name}</b>
                <span>{account.jobTitle ?? 'Job title not given'}</span>
              </p>
            </div>
            <Link href="/hiring/team">Open your team</Link>
          </div>
        </section>
        <div className={styles.leave}>
          <div>
            <h2>
              Work email <Badge tone="green">Checked</Badge>
            </h2>
            <p>
              <b>{account.workEmail}</b>
              {account.verifiedAt ? `, on ${formatDay(account.verifiedAt)}` : null}
              {recheck ? `. Check again by ${formatDay(recheck.by)}` : null}
            </p>
          </div>
        </div>
        <div className={styles.leave}>
          <div>
            <h2>Signing in</h2>
            <p>
              We send a code to <b>{signInEmail}</b> each time. There is no password.
            </p>
          </div>
          {signOut}
        </div>
        {plan ? (
          <div className={styles.leave}>
            <div>
              <h2>Your team’s plan</h2>
              <p>{plan.text}</p>
            </div>
            <ButtonLink href="/hiring/plans">See it</ButtonLink>
          </div>
        ) : null}
      </Card>
      <Card>
        <div className={styles.leave}>
          <div>
            <h2>Leave this company</h2>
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
      </Card>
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
            : `Rolish reads your logo from your website${isReviewed ? '' : ' once your company is checked'}. Until one is found, candidates see the first letter of your name.`}
        </p>
      </div>
      {!website && domain ? <AddWebsite domain={domain} /> : null}
    </div>
  );
}

// --- team -----------------------------------------------------------------------------

/** Who can read what. There is one kind of member, so this is the whole of it. */
const SEEN_BY = [
  { what: 'Messages, interview times and offers', you: true, team: true, them: true },
  { what: 'Notes about an applicant', you: true, team: true, them: false },
  { what: 'Scores you handed in', you: true, team: 'After their own', them: false },
  { what: 'Scores you have not handed in', you: true, team: false, them: false },
  { what: 'What a candidate earns or hopes to earn', you: false, team: false, them: true },
] as const;

function WhoSeesWhat({ companyName }: { companyName: string }) {
  const mark = (seen: boolean | string) =>
    typeof seen === 'string' ? (
      <span>{seen}</span>
    ) : (
      <>
        <Icon name={seen ? 'check' : 'dash'} size="sm" />
        <span className="visually-hidden">{seen ? 'Yes' : 'No'}</span>
      </>
    );
  return (
    <Card>
      <CardHeader
        title="Who sees what"
        subtitle={`Everybody at ${companyName} can do the same. No other company sees it.`}
      />
      <table className={styles.seen}>
        <caption className="visually-hidden">Who can read each thing</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">What</span>
            </th>
            <th scope="col">You</th>
            <th scope="col">Your team</th>
            <th scope="col">The candidate</th>
          </tr>
        </thead>
        <tbody>
          {SEEN_BY.map(({ what, you, team, them }) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              {[you, team, them].map((seen, index) => (
                <td key={index} data-seen={seen === false ? undefined : true}>
                  {mark(seen)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function TeamView({
  companyName,
  domain,
  team,
  joinUrl,
}: {
  companyName: string;
  domain: string | null;
  team: TeamMember[];
  /** Where a colleague signs up. */
  joinUrl: string;
}) {
  const isAlone = team.length === 1;
  const invite = (
    <Invite companyName={companyName} domain={domain} joinUrl={joinUrl} isAlone={isAlone} />
  );
  return (
    <CompanyFrame current="/hiring/team">
      <PageHeader
        title="Team"
        subtitle={`Everyone here can post roles and see applications for ${companyName}.`}
      />
      {isAlone ? invite : null}
      <Card>
        <table className={styles.team} data-testid="team-list">
          <caption className="visually-hidden">People who act for {companyName}</caption>
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Open roles posted</th>
              <th scope="col">Has done</th>
              <th scope="col">Email checked</th>
            </tr>
          </thead>
          <tbody>
            {team.map((member, index) => (
              <tr key={index}>
                <td>
                  <div className={styles.member}>
                    <Avatar name={member.name} size="lg" />
                    <div>
                      <b>{member.name}</b>
                      {member.isYou ? <Badge>You</Badge> : null}
                      <small>{member.jobTitle || 'No job title given'}</small>
                    </div>
                  </div>
                </td>
                <td>
                  {member.openRoles > 0 ? (
                    <>
                      {member.roleTitles.join(', ')}
                      {member.openRoles > member.roleTitles.length
                        ? ` and ${member.openRoles - member.roleTitles.length} more`
                        : null}
                    </>
                  ) : (
                    <span className={styles.quiet}>No open role</span>
                  )}
                </td>
                <td data-label="Has done">
                  {[
                    member.cardsIn > 0 ? plural(member.cardsIn, 'scorecard') : null,
                    member.invitesOut > 0 ? plural(member.invitesOut, 'invitation') : null,
                  ]
                    .filter(Boolean)
                    .join(', ') || <span className={styles.quiet}>Nothing yet</span>}
                </td>
                <td data-label="Checked">
                  {member.checkedAt ? formatDay(member.checkedAt) : 'Not known'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {isAlone ? null : invite}
      <WhoSeesWhat companyName={companyName} />
    </CompanyFrame>
  );
}
