import Link from 'next/link';
import { Badge, Card, CompanyMark, PageHeader, Popover, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import {
  datesText,
  daysText,
  HOW_IT_IS_COUNTED,
  listRates,
  PEOPLE_NEEDED,
  type CompanyRate,
} from '@/modules/answers';
import { getCompanyLogos } from '@/modules/companies';
import { Cell, NoneWaiting, Table } from '../../parts';
import styles from '../../staff.module.css';

/** Every company with something to count, whether or not candidates see it. */
export default async function StaffAnswersPage() {
  await requireStaff();
  const rates = await listRates();
  const logos = await getCompanyLogos(rates.map((rate) => rate.companyId));
  const shown = rates.filter((rate) => rate.isShown).length;
  const share = (rate: CompanyRate) => Math.round((rate.answered / rate.people) * 100);
  return (
    <Stack>
      <PageHeader
        title="Who answers"
        actions={
          <Popover label="How this is counted" title="How this is counted">
            <ul className={styles.howList}>
              {HOW_IT_IS_COUNTED.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Popover>
        }
      />
      <p className={styles.about}>
        How many people each company answered. Candidates see it from {PEOPLE_NEEDED} people:{' '}
        {shown} of these {rates.length} for now.
      </p>
      {rates.length === 0 ? (
        <NoneWaiting>Nothing is old enough to count yet.</NoneWaiting>
      ) : (
        <Card>
          <Table
            label="How often each company answers"
            columns={['Company', 'Answered', 'People', 'Share', 'Usual time', 'Candidates']}
          >
            {rates.map((rate) => (
              <tr key={rate.companyId} data-testid="company-rate">
                <Cell kind="main">
                  <div className={styles.record}>
                    <CompanyMark name={rate.companyName} logo={logos.get(rate.companyId)} />
                    <span>
                      <Link href={`/staff/companies/${rate.companyId}`} prefetch={false}>
                        {rate.companyName}
                      </Link>
                      <small>{datesText(rate)}</small>
                    </span>
                  </div>
                </Cell>
                <Cell label="Answered" isNumber>
                  {rate.answered}
                </Cell>
                <Cell label="People" isNumber>
                  {rate.people}
                </Cell>
                <Cell label="Share" isNumber>
                  {share(rate)}%
                </Cell>
                <Cell label="Usual time" isNumber>
                  {rate.usualDays === null ? 'Not known' : daysText(rate.usualDays)}
                </Cell>
                <Cell>
                  {rate.isShown ? <Badge tone="green">They see it</Badge> : <Badge>Hidden</Badge>}
                </Cell>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </Stack>
  );
}
