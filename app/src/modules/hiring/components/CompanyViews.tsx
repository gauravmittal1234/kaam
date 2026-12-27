import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  Icon,
  PageHeader,
  Popover,
  Stack,
  TabRow,
  type IconName,
} from '@/components/ui';
import { formatDay, plural } from '../format';
import type { HiringAccount, TeamMember } from '../verify';
import { EditName, InviteButton, LeaveButton, VerifyForm } from './CompanyControls';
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
export function VerifyFirst({ title, account }: { title: string; account?: HiringAccount }) {
  const held = account?.held;
  return (
    <Stack>
      <PageHeader title={title} />
      {held ? <Held {...held} /> : null}
      <Card>
        <div className={styles.welcome}>
          <div className={styles.start}>
            <div>
              <h2>Check your work email first</h2>
              <p>It shows that you work at the company. We email a one-time code to it.</p>
            </div>
            {account ? (
              <VerifyForm
                displayName={account.displayName ?? ''}
                jobTitle={account.jobTitle ?? ''}
                pendingEmail={account.pending?.email ?? null}
              />
            ) : (
              <ButtonLink href="/hiring/verify" variant="primary">
                Check my work email
              </ButtonLink>
            )}
            <ul className={styles.after}>
              <li>
                <Icon name="briefcase" size="sm" />
                Then post a role. Candidates it fits see it in their jobs.
              </li>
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
  logo,
}: {
  account: HiringAccount;
  /** What Rolish has on file about the company, as candidates read it. */
  facts: { label: string; value: string }[];
  logo?: string | null;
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
        <Card>
          <div className={styles.company}>
            <CompanyMark name={company.name} size="xl" logo={logo} />
            <div>
              <h1>{company.name}</h1>
              <p>
                <StandingBadge {...company} />
                {company.domain ? <span>{company.domain}</span> : null}
              </p>
            </div>
            {company.isOnHold || company.isDeclined ? null : (
              <ButtonLink href="/hiring/roles">See its roles</ButtonLink>
            )}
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
          {isWaiting ? (
            <ol className={styles.path}>
              <li data-done>
                <b>Work email checked</b>
                You can post roles now. They are marked “Not reviewed by Rolish”.
              </li>
              <li aria-current="step">
                <b>Someone at Rolish looks</b>
                We email you when it is decided, at the address you sign in with.
              </li>
              <li>
                <b>Candidates can apply</b>
                Until then nobody can apply through Rolish and no pitches arrive.
              </li>
            </ol>
          ) : null}
        </Card>
        <Card>
          <div className={styles.you}>
            <Avatar name={account.displayName ?? account.workEmail ?? '?'} size="lg" />
            <div>
              <h2>{account.displayName ?? 'Name not given'}</h2>
              <p className={styles.quiet}>{account.jobTitle ?? 'Job title not given'}</p>
            </div>
            <EditName fullName={account.displayName ?? ''} jobTitle={account.jobTitle ?? ''} />
          </div>
          <p className={styles.email}>
            <b>{account.workEmail}</b>
            <Badge tone="green">Checked</Badge>
            <span>
              {account.verifiedAt ? `On ${formatDay(account.verifiedAt)}` : null}
              {recheck ? `. Check again by ${formatDay(recheck.by)}` : null}
            </span>
          </p>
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
            <LeaveButton companyName={company.name} />
          </div>
        </Card>
      </div>
    </CompanyFrame>
  );
}

// --- team -----------------------------------------------------------------------------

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
  const invite = <InviteButton companyName={companyName} domain={domain} joinUrl={joinUrl} />;
  const isAlone = team.length === 1;
  return (
    <CompanyFrame current="/hiring/team">
      <PageHeader
        title="Team"
        subtitle={`Everyone here can post roles and see applications for ${companyName}.`}
        actions={isAlone ? undefined : invite}
      />
      <Card>
        <table className={styles.team} data-testid="team-list">
          <caption className="visually-hidden">People who act for {companyName}</caption>
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Open roles posted</th>
              <th scope="col">Work email checked</th>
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
                  {member.openRoles > 0 ? plural(member.openRoles, 'open role') : 'No open role'}
                </td>
                <td data-label="Checked">
                  {member.checkedAt ? formatDay(member.checkedAt) : 'Not known'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isAlone ? (
          <div className={styles.alone}>
            <span>
              <Icon name="plus" size="sm" />
            </span>
            <p className={styles.quiet}>
              You are the only one here. A colleague can read applications and answer with you.
            </p>
            {invite}
          </div>
        ) : null}
      </Card>
    </CompanyFrame>
  );
}
