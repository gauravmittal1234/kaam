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
import type { CompanyRoleSummary } from '../roles';
import type { HiringAccount, TeamMember } from '../verify';
import { EditName, Invite, LeaveButton, VerifyForm } from './CompanyControls';
import styles from './settings.module.css';

const PAGES = [
  { href: '/hiring/verify', label: 'Company', icon: 'briefcase' },
  { href: '/hiring/team', label: 'Team', icon: 'people' },
  { href: '/hiring/account', label: 'Your account', icon: 'user' },
] as const satisfies { href: string; label: string; icon: IconName }[];

/** The company, its team and the person's own account: one place, with a list at the side. */
export function CompanyFrame({
  current,
  hasAccount,
  children,
}: {
  current: (typeof PAGES)[number]['href'];
  /** Before the work email is checked the account is a page of its own. After, it is on Company. */
  hasAccount?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <TabRow label="Company and account" current={current} className={styles.pages}>
        {PAGES.filter(({ href }) => hasAccount || href !== '/hiring/account').map(
          ({ href, label, icon }) => (
            <Link key={href} href={href} aria-current={href === current ? 'page' : undefined}>
              <Icon name={icon} size="sm" />
              {label}
            </Link>
          ),
        )}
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
  logo,
  roles,
  team,
  signInEmail,
  deletion,
}: {
  account: HiringAccount;
  /** What Rolish has on file about the company, as candidates read it. */
  facts: { label: string; value: string }[];
  logo?: string | null;
  /** Its open roles, the newest first. Empty while it may not act. */
  roles: CompanyRoleSummary[];
  team: TeamMember[];
  /** Where their sign-in codes go. */
  signInEmail: string;
  /** The way to delete their account. */
  deletion: ReactNode;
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
        {company.isOnHold || company.isDeclined ? null : <OpenRoles roles={roles} />}
        <Card>
          <div className={styles.you} id="account">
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
              <h2>Signing in</h2>
              <p>
                We send a code to <b>{signInEmail}</b> each time. There is no password.
              </p>
            </div>
          </div>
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
          <div className={styles.leave} data-testid="delete-account">
            <div>
              <h2>Delete my account</h2>
              <p>You see what goes and what stays before anything happens.</p>
            </div>
            {deletion}
          </div>
        </Card>
      </div>
    </CompanyFrame>
  );
}

const ROLES_SHOWN = 4;

/** What candidates can find there now, and who came for it. */
function OpenRoles({ roles }: { roles: CompanyRoleSummary[] }) {
  const open = roles.filter((role) => role.isOpen);
  return (
    <Card>
      <div className={styles.rolesHead}>
        <h2>Open roles{open.length > ROLES_SHOWN ? null : <span> {open.length}</span>}</h2>
        <ButtonLink href={open.length > 0 ? '/hiring/roles' : '/hiring/roles/new'} size="sm">
          {open.length > ROLES_SHOWN
            ? `See all ${open.length}`
            : open.length > 0
              ? 'All roles'
              : 'Post a role'}
        </ButtonLink>
      </div>
      {open.length > 0 ? (
        <ul className={styles.roles}>
          {open.slice(0, ROLES_SHOWN).map((role) => (
            <li key={role.roleId}>
              <div>
                <Link href={`/hiring/roles/${role.roleId}`}>{role.title}</Link>
                <small>{role.places.join(', ') || 'No place given'}</small>
              </div>
              <span>{role.total > 0 ? plural(role.total, 'applicant') : 'Nobody yet'}</span>
              <Icon name="next" size="sm" />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.noRoles}>
          None now. Candidates find a role in their jobs once you post it.
        </p>
      )}
    </Card>
  );
}

// --- team -----------------------------------------------------------------------------

export function TeamView({
  companyName,
  domain,
  team,
  joinUrl,
  after,
}: {
  companyName: string;
  domain: string | null;
  team: TeamMember[];
  /** Where a colleague signs up. */
  joinUrl: string;
  /** Under the list: what the whole team shares. */
  after?: ReactNode;
}) {
  return (
    <CompanyFrame current="/hiring/team">
      <PageHeader
        title="Team"
        subtitle={`Everyone here can post roles and see applications for ${companyName}.`}
      />
      <Invite
        companyName={companyName}
        domain={domain}
        joinUrl={joinUrl}
        isAlone={team.length === 1}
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
      </Card>
      {after}
    </CompanyFrame>
  );
}
