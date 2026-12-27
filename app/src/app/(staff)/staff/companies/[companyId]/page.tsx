import { notFound } from 'next/navigation';
import { Badge, Card, CardBody, CardHeader, Frame, PageHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { isAppError } from '@/lib/errors';
import { listCompanyPeople } from '@/modules/hiring';
import { recordOpened } from '@/modules/staff';
import { letPersonBackAction, removePersonAction } from '../../../actions';
import { DecisionForm } from '../../../DecisionForm';
import { formatWhen, parsePageId } from '../../../format';
import { DeclineForm, HoldForm, LiftHoldForm } from '../../../holds';
import { Facts } from '../../../parts';
import styles from '../../../staff.module.css';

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
  return (
    <>
      <PageHeader
        back={{ href: '/staff/companies', label: 'Companies' }}
        title={company.name}
        subtitle={`Company ${id}. Domain: ${company.domain ?? 'none'}`}
        actions={
          company.isOnHold ? (
            <Badge tone="red">{company.isDeclined ? 'Declined' : 'On hold'}</Badge>
          ) : company.isReviewed ? (
            <Badge tone="green">Reviewed</Badge>
          ) : (
            <Badge tone="amber">Not reviewed</Badge>
          )
        }
      />
      <Frame
        kind="work"
        right={
          <Card>
            <CardHeader
              title={company.isOnHold ? 'Let it back' : 'Take it back'}
              subtitle={
                company.isOnHold
                  ? 'Its team sees no applicants, and nothing is sent to it.'
                  : 'Puts the company on hold.'
              }
            />
            <CardBody className={styles.decide}>
              {company.isOnHold ? <LiftHoldForm companyId={id} /> : <HoldForm companyId={id} />}
              {company.isReviewed || company.isDeclined ? null : (
                <DeclineForm companyId={id} name={company.name} />
              )}
            </CardBody>
          </Card>
        }
      >
        <Card>
          <CardHeader
            title="People who act for it"
            subtitle="Each has a checked work email there."
          />
          {verified.length === 0 ? <CardBody>Nobody.</CardBody> : null}
          <ul className={styles.rows}>
            {verified.map((person) => (
              <li key={person.userId} className={styles.row} data-testid="company-person">
                <div className={styles.main}>
                  <div className={styles.title}>{person.name ?? `Person ${person.userId}`}</div>
                  <Facts>
                    <span>Person {person.userId}</span>
                    {person.jobTitle ? <span>{person.jobTitle}</span> : null}
                    {person.workEmail ? <span>{person.workEmail}</span> : null}
                    {person.verifiedAt ? (
                      <span>Checked {formatWhen(person.verifiedAt)}</span>
                    ) : null}
                  </Facts>
                </div>
                <div className={styles.actions}>
                  <DecisionForm
                    action={removePersonAction}
                    values={{ companyId: id, userId: person.userId }}
                    submit="Yes, remove this person"
                    confirm={{
                      open: 'Remove…',
                      text: 'They stop acting for this company at once and cannot check a work email there again until you let them back. Colleagues stay. If nobody is left, the roles posted on Rolish close.',
                    }}
                    about={`person ${person.userId}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        {removed.length > 0 ? (
          <Card>
            <CardHeader title="Removed by staff" />
            <ul className={styles.rows}>
              {removed.map((person) => (
                <li key={person.userId} className={styles.row} data-testid="removed-person">
                  <div className={styles.main}>
                    <div className={styles.title}>{person.name ?? `Person ${person.userId}`}</div>
                    <Facts>
                      <span>Person {person.userId}</span>
                      <span>
                        Removed {formatWhen(person.removedAt)} by {person.by}
                      </span>
                    </Facts>
                  </div>
                  <div className={styles.side}>
                    <DecisionForm
                      action={letPersonBackAction}
                      values={{ companyId: id, userId: person.userId }}
                      submit="Let back"
                      about={`person ${person.userId}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </Frame>
    </>
  );
}
