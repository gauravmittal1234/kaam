import { Card, CardBody, CardHeader, Field } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listCompaniesToReview, listDoubtfulDomains } from '@/modules/hiring';
import { approveCompanyAction, resolveHeldAction, unapproveCompanyAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Facts } from '../../parts';
import styles from '../../staff.module.css';

export default async function StaffCompaniesPage() {
  await requireStaff();
  const [{ companies, held }, doubtful] = await Promise.all([
    listCompaniesToReview(),
    listDoubtfulDomains(),
  ]);
  return (
    <>
      <Card>
        <CardHeader
          level={1}
          title="Companies to review"
          subtitle="Added by a hiring user. Approve one when the name and the email domain belong to the same real company."
        />
        {companies.length === 0 ? <CardBody>None waiting.</CardBody> : null}
        <ul className={styles.rows}>
          {companies.map((company) => (
            <li key={company.id} className={styles.row} data-testid="company-to-review">
              <div className={styles.main}>
                <div className={styles.title}>{company.name}</div>
                <Facts>
                  <span>Company {company.id}</span>
                  <span>Domain: {company.emailDomain ?? 'none'}</span>
                  <span>Added {formatWhen(company.createdAt)}</span>
                  <span>People with a checked work email: {company.verifiedPeople}</span>
                  <span>Open roles: {company.openRoles}</span>
                </Facts>
              </div>
              <div className={styles.side}>
                <DecisionForm
                  action={approveCompanyAction}
                  values={{ companyId: company.id }}
                  submit="Approve"
                  about={company.name}
                />
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Held names"
          subtitle="Someone asked to add a company whose name is already here, from another email domain."
        />
        {held.length === 0 ? <CardBody>None waiting.</CardBody> : null}
        <ul className={styles.rows}>
          {held.map((item) => {
            const existing = `${item.matchedCompanyName} (company ${item.matchedCompanyId})`;
            const about = `${item.name}, ${item.emailDomain}`;
            return (
              <li key={item.id} className={styles.row} data-testid="held-company">
                <div className={styles.main}>
                  <div className={styles.title}>{item.name}</div>
                  <Facts>
                    <span>Request {item.id}</span>
                    <span>Asked from: {item.emailDomain}</span>
                    <span>Asked {formatWhen(item.createdAt)}</span>
                    <span>
                      Same name as {existing}, domain {item.matchedCompanyDomain ?? 'none'}
                    </span>
                  </Facts>
                </div>
                <div className={styles.actions}>
                  <DecisionForm
                    action={resolveHeldAction}
                    values={{ heldId: item.id, decision: 'attached' }}
                    submit="Yes, it is the same company"
                    confirm={{
                      open: 'Attach…',
                      text: `Everyone with a checked ${item.emailDomain} address will be able to join ${existing} and read its applications. A company’s email domain is never replaced afterwards.`,
                    }}
                    about={about}
                  />
                  <DecisionForm
                    action={resolveHeldAction}
                    values={{ heldId: item.id, decision: 'created' }}
                    submit="Yes, add it as a separate company"
                    confirm={{
                      open: 'Create…',
                      text: `This adds a second, reviewed company called ${item.name} with the domain ${item.emailDomain}. Candidates will see both.`,
                    }}
                    about={about}
                  />
                  <DecisionForm
                    action={resolveHeldAction}
                    values={{ heldId: item.id, decision: 'refused' }}
                    submit="Yes, refuse it"
                    confirm={{
                      open: 'Refuse…',
                      text: 'The person who asked is not put into any company.',
                    }}
                    about={about}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <CardHeader title="Take back an approval" />
        <CardBody>
          <DecisionForm
            action={unapproveCompanyAction}
            values={{}}
            submit="Take back"
            variant="quiet"
            about="an approval"
          >
            <Field
              label="Company number"
              name="companyId"
              inputMode="numeric"
              autoComplete="off"
              hint="It is in the log, beside the approval."
              required
            />
          </DecisionForm>
        </CardBody>
      </Card>

      {doubtful.length > 0 ? (
        <Card>
          <CardHeader
            title="Stored domains to look at"
            subtitle="Today’s rule would refuse these. Nothing is changed here."
          />
          <ul className={styles.rows}>
            {doubtful.map((item) => (
              <li key={`${item.companyId}-${item.domain}`} className={styles.row}>
                <div className={styles.main}>
                  <div className={styles.title}>{item.name}</div>
                  <Facts>
                    <span>Company {item.companyId}</span>
                    <span>
                      {item.domain}: {item.problem}
                    </span>
                  </Facts>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
