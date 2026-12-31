import Link from 'next/link';
import { Badge, CompanyMark, Card, PageHeader, Stack, Tabs } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { findCompaniesByName, getCompanyLogos, listCompaniesOnHold } from '@/modules/companies';
import { listCompaniesToReview, listDoubtfulDomains } from '@/modules/hiring';
import { listStoppedBoards } from '@/modules/stopped-boards';
import { approveCompanyAction, resolveHeldAction, tryBoardAgainAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatAge, formatWhen } from '../../format';
import { DeclineForm, HOLD_REASON_LABEL, LiftHoldForm } from '../../holds';
import { Cell, NoneWaiting, Search, Table } from '../../parts';
import { WhatChanged } from '../../WhatChanged';
import { StandingBadge } from '../../StandingBadge';
import styles from '../../staff.module.css';

const VIEWS = ['review', 'names', 'hold', 'domains', 'boards'] as const;
type View = (typeof VIEWS)[number];

/** What each list is, for the one line over it. */
const ABOUT: Record<View, string> = {
  review: 'Approve one when the name and the email domain belong to the same real company.',
  names: 'Someone asked to add a company whose name is already here, from another email domain.',
  hold: 'Its team sees no applicants, and nothing is sent to it.',
  boards: 'These career sites refused our reader. Try one again only if they agreed.',
  domains: 'Today’s rule would refuse these stored domains. Nothing is changed here.',
};

export default async function StaffCompaniesPage({ searchParams }: PageProps<'/staff/companies'>) {
  await requireStaff();
  const query = await searchParams;
  const text = typeof query.name === 'string' ? query.name.trim().slice(0, 120) : '';
  const view = VIEWS.find((item) => item === query.show) ?? 'review';
  const [{ companies, held }, doubtful, onHold, stopped, found] = await Promise.all([
    listCompaniesToReview(),
    listDoubtfulDomains(),
    listCompaniesOnHold(),
    listStoppedBoards(),
    findCompaniesByName(text),
  ]);
  const now = new Date();
  const listed = text ? found : view === 'review' ? companies : view === 'hold' ? onHold : [];
  const logos = await getCompanyLogos(listed.map((item) => item.id));
  const tab = (value: View, label: string, count: number) => ({
    value,
    label,
    count,
    href: value === 'review' ? '/staff/companies' : `/staff/companies?show=${value}`,
  });
  const name = (company: { id: number; name: string }, detail: string) => (
    <div className={styles.record}>
      <CompanyMark name={company.name} logo={logos.get(company.id)} />
      <span>
        <Link href={`/staff/companies/${company.id}`} prefetch={false}>
          {company.name}
        </Link>
        <small>{detail}</small>
      </span>
    </div>
  );
  const problemOf = (id: number) => doubtful.find((item) => item.companyId === id)?.problem;
  return (
    <Stack>
      <PageHeader
        title="Companies"
        actions={
          <Search
            action="/staff/companies"
            name="name"
            label="Find a company by name"
            value={text}
          />
        }
      />
      {text ? (
        <p className={styles.about}>
          {found.length === 0
            ? `No company is called “${text}”.`
            : `Companies called something like “${text}”.`}{' '}
          <Link href="/staff/companies">Back to the queue</Link>
        </p>
      ) : (
        <>
          <Tabs
            isMenuOnPhone
            label="Which companies"
            current={view}
            options={[
              tab('review', 'To review', companies.length),
              tab('names', 'Held names', held.length),
              tab('hold', 'On hold or declined', onHold.length),
              ...(doubtful.length > 0 || view === 'domains'
                ? [tab('domains', 'Domains to look at', doubtful.length)]
                : []),
              ...(stopped.length > 0 || view === 'boards'
                ? [tab('boards', 'Stopped job boards', stopped.length)]
                : []),
            ]}
          />
          <p className={styles.about}>{ABOUT[view]}</p>
        </>
      )}

      {text && found.length > 0 ? (
        <Card>
          <Table label="Companies found" columns={['Company', 'Status']}>
            {found.map((company) => (
              <tr key={company.id} className={styles.opens} data-testid="company-found">
                <Cell kind="main">{name(company, company.domain ?? 'No domain')}</Cell>
                <Cell>
                  <StandingBadge {...company} />
                </Cell>
              </tr>
            ))}
          </Table>
        </Card>
      ) : null}

      {!text && view === 'review' ? (
        companies.length === 0 ? (
          <NoneWaiting>No company waits for review.</NoneWaiting>
        ) : (
          <Card>
            <Table
              label="Companies to review"
              columns={['Company', 'Look for', 'People', 'Open roles', 'Waiting', '']}
            >
              {companies.map((company) => {
                const problem = problemOf(company.id);
                return (
                  <tr key={company.id} data-testid="company-to-review">
                    <Cell kind="main">{name(company, company.emailDomain ?? 'No domain')}</Cell>
                    <Cell>
                      {company.isSecondReview ? (
                        <WhatChanged
                          was={{ name: company.wasName ?? '', website: company.wasWebsite }}
                          now={{ name: company.name, website: company.websiteDomain }}
                          emailDomain={company.emailDomain}
                        />
                      ) : problem ? (
                        <span className={styles.flagged}>The domain is {problem}</span>
                      ) : company.emailDomain ? (
                        <a
                          href={`https://${company.emailDomain}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className={styles.out}
                        >
                          Is {company.emailDomain} theirs?
                        </a>
                      ) : (
                        <span className={styles.flagged}>No domain to compare</span>
                      )}
                    </Cell>
                    <Cell label="People" isNumber>
                      {company.verifiedPeople}
                    </Cell>
                    <Cell label="Open roles" isNumber>
                      {company.openRoles}
                    </Cell>
                    <Cell label="Waiting" isNumber>
                      <time title={formatWhen(company.createdAt)}>
                        {formatAge(company.createdAt, now)}
                      </time>
                    </Cell>
                    <Cell kind="actions">
                      <DecisionForm
                        action={approveCompanyAction}
                        values={{
                          companyId: company.id,
                          name: company.name,
                          website: company.websiteDomain ?? '',
                        }}
                        submit="Approve"
                        about={company.name}
                      />
                      <DeclineForm companyId={company.id} name={company.name} />
                    </Cell>
                  </tr>
                );
              })}
            </Table>
          </Card>
        )
      ) : null}

      {!text && view === 'names' ? (
        held.length === 0 ? (
          <NoneWaiting>No name is held.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Held names" columns={['Asked for', 'Already here', 'Waiting', '']}>
              {held.map((item) => {
                const existing = `${item.matchedCompanyName} (company ${item.matchedCompanyId})`;
                const about = `${item.name}, ${item.emailDomain}`;
                return (
                  <tr key={item.id} data-testid="held-company">
                    <Cell kind="main">
                      <span>
                        <strong>{item.name}</strong>
                        <small>From {item.emailDomain}</small>
                      </span>
                    </Cell>
                    <Cell label="Already here">
                      <span>
                        <Link href={`/staff/companies/${item.matchedCompanyId}`} prefetch={false}>
                          {item.matchedCompanyName}
                        </Link>
                        <small>{item.matchedCompanyDomain ?? 'No domain'}</small>
                      </span>
                    </Cell>
                    <Cell label="Waiting" isNumber>
                      <time title={formatWhen(item.createdAt)}>
                        {formatAge(item.createdAt, now)}
                      </time>
                    </Cell>
                    <Cell kind="actions">
                      <DecisionForm
                        action={resolveHeldAction}
                        values={{ heldId: item.id, decision: 'attached' }}
                        submit="Yes, it is the same company"
                        confirm={{
                          open: 'Same company…',
                          title: `Is it the same company as ${item.matchedCompanyName}?`,
                          text: `Everyone with a checked ${item.emailDomain} address will be able to join ${existing} and read its applications. A company’s email domain is never replaced afterwards.`,
                        }}
                        about={about}
                      />
                      <DecisionForm
                        action={resolveHeldAction}
                        values={{ heldId: item.id, decision: 'created' }}
                        submit="Yes, add it as a separate company"
                        confirm={{
                          open: 'Add as new…',
                          title: `Add ${item.name} as a second company?`,
                          text: `This adds a second, reviewed company called ${item.name} with the domain ${item.emailDomain}. Candidates will see both.`,
                        }}
                        about={about}
                      />
                      <DecisionForm
                        action={resolveHeldAction}
                        values={{ heldId: item.id, decision: 'refused' }}
                        submit="Yes, refuse it"
                        variant="ghost"
                        confirm={{
                          open: 'Refuse…',
                          title: `Refuse ${item.name}?`,
                          text: 'The person who asked is not put into any company.',
                          isDestructive: true,
                        }}
                        about={about}
                      />
                    </Cell>
                  </tr>
                );
              })}
            </Table>
          </Card>
        )
      ) : null}

      {!text && view === 'hold' ? (
        onHold.length === 0 ? (
          <NoneWaiting>No company is on hold.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Companies on hold" columns={['Company', 'Reason', 'Since', '']}>
              {onHold.map((company) => (
                <tr key={company.id} data-testid="company-held">
                  <Cell kind="main">
                    {name(company, company.reason === 'declined' ? 'Declined' : 'On hold')}
                  </Cell>
                  <Cell>{HOLD_REASON_LABEL[company.reason ?? 'other']}</Cell>
                  <Cell label="Since">
                    {company.heldAt ? formatWhen(company.heldAt) : 'Not known'}
                  </Cell>
                  <Cell kind="actions">
                    <LiftHoldForm companyId={company.id} />
                  </Cell>
                </tr>
              ))}
            </Table>
          </Card>
        )
      ) : null}

      {!text && view === 'domains' ? (
        doubtful.length === 0 ? (
          <NoneWaiting>Every stored domain passes the rule.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Domains to look at" columns={['Company', 'Problem', '']}>
              {doubtful.map((item) => (
                <tr key={`${item.companyId}-${item.domain}`} className={styles.opens}>
                  <Cell kind="main">
                    <span>
                      <Link href={`/staff/companies/${item.companyId}`} prefetch={false}>
                        {item.name}
                      </Link>
                      <small>{item.domain}</small>
                    </span>
                  </Cell>
                  <Cell>The domain is {item.problem}</Cell>
                  <Cell>
                    <Badge tone="amber">Look at it</Badge>
                  </Cell>
                </tr>
              ))}
            </Table>
          </Card>
        )
      ) : null}

      {!text && view === 'boards' ? (
        stopped.length === 0 ? (
          <NoneWaiting>No job board is stopped.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Stopped job boards" columns={['Company', 'Reason', 'Since', '']}>
              {stopped.map((board) => (
                <tr key={board.companyId} data-testid="board-stopped">
                  <Cell kind="main">
                    <span>
                      <Link href={`/staff/companies/${board.companyId}`} prefetch={false}>
                        {board.name}
                      </Link>
                      <small>
                        <a
                          href={board.address}
                          target="_blank"
                          rel="noreferrer noopener"
                          className={styles.out}
                        >
                          {board.system}
                        </a>
                      </small>
                    </span>
                  </Cell>
                  <Cell>
                    <span>
                      {board.reason}
                      {board.stopsFamily ? <small>No {board.system} board is read.</small> : null}
                    </span>
                  </Cell>
                  <Cell label="Since">{formatWhen(board.since)}</Cell>
                  <Cell kind="actions">
                    <DecisionForm
                      action={tryBoardAgainAction}
                      values={{ companyId: board.companyId }}
                      submit="Try again"
                      about={`${board.name}, ${board.system}`}
                    />
                  </Cell>
                </tr>
              ))}
            </Table>
          </Card>
        )
      ) : null}
    </Stack>
  );
}
