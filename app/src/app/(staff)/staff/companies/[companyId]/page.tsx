import { notFound } from 'next/navigation';
import { Avatar, BackLink, Badge, CompanyMark, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { isAppError } from '@/lib/errors';
import { getCompany, getCompanyLogos } from '@/modules/companies';
import { listCompanyPeople, listRolesForStaff, loadLastApproved } from '@/modules/hiring';
import { listStaffActions, recordOpened } from '@/modules/staff';
import { approveCompanyAction, letPersonBackAction, removePersonAction } from '../../../actions';
import { ActionLog } from '../../../ActionLog';
import { DecisionForm } from '../../../DecisionForm';
import { formatWhen, parsePageId } from '../../../format';
import { DeclineForm, HoldForm, LiftHoldForm } from '../../../holds';
import { Cell, NoneWaiting, Part, Table } from '../../../parts';
import { WhatChanged } from '../../../WhatChanged';
import { StandingBadge } from '../../../StandingBadge';
import styles from '../../../staff.module.css';

const ROLES_SHOWN = 10;

function Count({ n, one, many }: { n: number; one: string; many: string }) {
  return (
    <li>
      <p>
        <strong>{n.toLocaleString('en-IN')}</strong> <span>{n === 1 ? one : many}</span>
      </p>
    </li>
  );
}

export default async function StaffCompanyPage({
  params,
}: PageProps<'/staff/companies/[companyId]'>) {
  const staff = await requireStaff();
  const id = parsePageId((await params).companyId);
  if (id === null) notFound();
  const { company, verified, removed } = await listCompanyPeople(id).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'not_found') notFound();
    throw error;
  });
  // Names and work emails: who read them is on the record.
  await recordOpened(staff, { action: 'company.open_people', type: 'company', id });
  const [logos, history, roles, record, was] = await Promise.all([
    getCompanyLogos([id]),
    listStaffActions({ subject: { type: 'company', id }, limit: 20 }),
    listRolesForStaff(id),
    getCompany(id),
    loadLastApproved(id),
  ]);
  const website = record?.websiteDomain ?? null;
  const open = roles.filter((role) => role.isOpen);
  const applicants = roles.reduce((sum, role) => sum + role.applicants, 0);
  const isWaiting = !company.isReviewed && !company.isOnHold;
  return (
    <Stack>
      <header className={styles.recordHead}>
        <BackLink href="/staff/companies" label="Companies" />
        <div>
          <CompanyMark name={company.name} size="lg" logo={logos.get(id)} />
          <div>
            <h1>{company.name}</h1>
            <p>
              <StandingBadge {...company} />
              <span>{company.domain ?? 'No domain'}</span>
              <span>Company {id}</span>
            </p>
          </div>
          <div className={styles.buttons}>
            {isWaiting ? (
              <DecisionForm
                action={approveCompanyAction}
                values={{ companyId: id, name: company.name, website: website ?? '' }}
                submit="Approve"
                variant="primary"
                about={company.name}
              />
            ) : null}
            {company.isOnHold ? (
              <LiftHoldForm companyId={id} />
            ) : (
              <HoldForm companyId={id} name={company.name} />
            )}
            {isWaiting ? <DeclineForm companyId={id} name={company.name} /> : null}
          </div>
        </div>
      </header>

      {isWaiting ? (
        <section className={styles.why} aria-label="Why it waits">
          <h2>
            {company.domain
              ? `Is ${company.domain} really ${company.name}?`
              : 'It has no domain to compare'}
          </h2>
          {was ? (
            <WhatChanged
              was={was}
              now={{ name: company.name, website }}
              emailDomain={company.domain}
            />
          ) : null}
          <p>
            {was
              ? 'Its team changed it after you approved it, and people may have applied to it. Approve it when it is still the same real company.'
              : 'Somebody added this company themselves. Approve it when the name and the email domain belong to the same real company.'}
          </p>
          {company.domain ? (
            <a href={`https://${company.domain}`} target="_blank" rel="noreferrer noopener">
              Open {company.domain}
            </a>
          ) : null}
          {website && website !== company.domain ? (
            <>
              <p>
                Its team gave {website} as its website. Once you approve, its logo is read there and
                people with an address there can act for it too.
              </p>
              <a href={`https://${website}`} target="_blank" rel="noreferrer noopener">
                Open {website}
              </a>
            </>
          ) : null}
        </section>
      ) : null}

      <ul className={styles.lines} aria-label="What it has on Rolish">
        <Count n={open.length} one="open role" many="open roles" />
        <Count n={applicants} one="applicant" many="applicants" />
        <Count n={verified.length} one="person acts for it" many="people act for it" />
      </ul>

      {roles.length > 0 ? (
        <Part title="Roles" help="How many applied, and nothing about who.">
          <Table label="Roles" columns={['Role', 'Applicants', 'Came from', 'Status']}>
            {(open.length > 0 ? open : roles).slice(0, ROLES_SHOWN).map((role) => (
              <tr key={role.roleId} data-testid="company-role">
                <Cell kind="main">
                  <span>
                    <strong>{role.title}</strong>
                    <small>Listed {formatWhen(role.listedAt)}</small>
                  </span>
                </Cell>
                <Cell label="Applicants" isNumber>
                  {role.applicants.toLocaleString('en-IN')}
                </Cell>
                <Cell>{role.isPostedHere ? 'Posted on Rolish' : 'Its job board'}</Cell>
                <Cell>
                  {role.isOpen ? <Badge tone="green">Open</Badge> : <Badge>Closed</Badge>}
                </Cell>
              </tr>
            ))}
          </Table>
          {roles.length > ROLES_SHOWN || (open.length > 0 && open.length < roles.length) ? (
            <p className={styles.pager}>
              {Math.min(open.length || roles.length, ROLES_SHOWN)} of {roles.length} roles, the
              newest {open.length > 0 ? 'open ones' : 'ones'} first.
            </p>
          ) : null}
        </Part>
      ) : null}

      <Part title="People who act for it" help="Each has a checked work email there.">
        {verified.length === 0 ? (
          <p className={styles.nobody}>Nobody acts for it now.</p>
        ) : (
          <Table label="People who act for it" columns={['Person', 'Work email', 'Checked', '']}>
            {verified.map((person) => {
              const name = person.name ?? `Person ${person.userId}`;
              return (
                <tr key={person.userId} data-testid="company-person">
                  <Cell kind="main">
                    <div className={styles.record}>
                      <Avatar name={name} />
                      <span>
                        <strong>{name}</strong>
                        <small>{person.jobTitle || 'No job title'}</small>
                      </span>
                    </div>
                  </Cell>
                  <Cell>{person.workEmail ?? 'None'}</Cell>
                  <Cell label="Checked">
                    {person.verifiedAt ? formatWhen(person.verifiedAt) : 'Not known'}
                  </Cell>
                  <Cell kind="actions">
                    <DecisionForm
                      action={removePersonAction}
                      values={{ companyId: id, userId: person.userId }}
                      submit="Yes, remove this person"
                      variant="ghost"
                      confirm={{
                        open: 'Remove…',
                        title: `Remove ${name} from ${company.name}?`,
                        text: 'They stop acting for this company at once and cannot check a work email there again until you let them back. Colleagues stay. If nobody is left, the roles posted on Rolish close.',
                        isDestructive: true,
                      }}
                      about={`person ${person.userId}`}
                    />
                  </Cell>
                </tr>
              );
            })}
          </Table>
        )}
      </Part>

      {removed.length > 0 ? (
        <Part title="Removed by staff">
          <Table label="Removed by staff" columns={['Person', 'Removed', '']}>
            {removed.map((person) => (
              <tr key={person.userId} data-testid="removed-person">
                <Cell kind="main">
                  <strong>{person.name ?? `Person ${person.userId}`}</strong>
                </Cell>
                <Cell label="Removed">
                  {formatWhen(person.removedAt)} by {person.by}
                </Cell>
                <Cell kind="actions">
                  <DecisionForm
                    action={letPersonBackAction}
                    values={{ companyId: id, userId: person.userId }}
                    submit="Let back"
                    about={`person ${person.userId}`}
                  />
                </Cell>
              </tr>
            ))}
          </Table>
        </Part>
      ) : null}

      <Part title="What staff did">
        {history.length > 0 ? (
          <ActionLog rows={history} />
        ) : (
          <NoneWaiting>Nothing yet.</NoneWaiting>
        )}
      </Part>
    </Stack>
  );
}
