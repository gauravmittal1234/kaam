import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  SelectField,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isBookingOn, listInsiders } from '@/modules/insiders';
import { insiderStyles as styles, NetworkTabs, TestMoney } from '@/modules/insiders/components';
import {
  BOOKING_OFF,
  formatPaise,
  LANGUAGE_LABEL,
  LANGUAGES,
  SESSION_KINDS,
  TOPIC_LABEL,
  TOPICS,
} from '@/modules/insiders/constants';
import { formatWhen } from '@/modules/insiders/schedule';

export const metadata: Metadata = { title: 'Insiders', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function InsidersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { insiders, total, hasMore, filters, companies } = await listInsiders(
    user.id,
    await searchParams,
  );
  const isFiltered =
    filters.companyId || filters.topic || filters.language || filters.minutes || filters.mine;
  const pageLink = (page: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, page })) {
      if (value !== null) query.set(key, String(value));
    }
    return `/insiders?${query}`;
  };
  return (
    <div className={styles.stack}>
      <NetworkTabs current="/insiders" />
      <Card>
        <CardHeader
          level={1}
          title="Insiders"
          subtitle="Book a conversation with someone who works at a company, to learn about the team, the role and how interviews run there."
        />
        <div className={styles.section}>
          <p>
            {SESSION_KINDS.map(
              (kind) => `${formatPaise(kind.pricePaise)} for ${kind.minutes} minutes`,
            ).join(', ')}
            . Rolish sets the price and sells the session. Referrals are never sold: you pay for a
            conversation, not for a referral, an interview or a job.
          </p>
          <TestMoney />
          {isBookingOn() ? null : (
            <p className={styles.notice} data-testid="booking-off">
              <Icon name="lock" size="sm" />
              <span>{BOOKING_OFF}</span>
            </p>
          )}
        </div>
        {companies.length > 0 ? (
          <form className={styles.section} method="get" aria-label="Filter insiders">
            <div className={styles.filters}>
              <SelectField label="Company" name="companyId" defaultValue={filters.companyId ?? ''}>
                <option value="">Any company</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Topic" name="topic" defaultValue={filters.topic ?? ''}>
                <option value="">Any topic</option>
                {TOPICS.map((topic) => (
                  <option key={topic} value={topic}>
                    {TOPIC_LABEL[topic]}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Language" name="language" defaultValue={filters.language ?? ''}>
                <option value="">Any language</option>
                {LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {LANGUAGE_LABEL[language]}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Length" name="minutes" defaultValue={filters.minutes ?? ''}>
                <option value="">Any length</option>
                {SESSION_KINDS.map((kind) => (
                  <option key={kind.minutes} value={kind.minutes}>
                    {kind.minutes} minutes
                  </option>
                ))}
              </SelectField>
            </div>
            <div className={styles.filterEnd}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  name="mine"
                  value="1"
                  defaultChecked={filters.mine === '1'}
                />
                <span>Only companies I have a match or pitch with</span>
              </label>
              <Button type="submit" size="sm">
                Show
              </Button>
              {isFiltered ? (
                <ButtonLink href="/insiders" variant="ghost" size="sm">
                  Clear filters
                </ButtonLink>
              ) : null}
            </div>
          </form>
        ) : null}
        {insiders.length === 0 ? (
          <EmptyState
            title={isFiltered ? 'No insider fits these filters' : 'No insiders with free time yet'}
            action={
              isFiltered ? null : (
                <ButtonLink href="/insiders/offer">Offer sessions yourself</ButtonLink>
              )
            }
          >
            {isFiltered
              ? 'Try another company or topic, or clear the filters.'
              : 'People who work at companies on Rolish appear here when they offer sessions and have a free time in the next four weeks.'}
          </EmptyState>
        ) : (
          <ul className={styles.list} aria-label={`${total} insiders`}>
            {insiders.map((insider) => (
              <li key={insider.insiderId} data-testid="insider-row">
                <Avatar name={insider.firstName} />
                <div className={styles.who}>
                  <Link href={`/insiders/${insider.insiderId}`}>{insider.firstName}</Link>
                  <span>
                    {insider.roleTitle}, {insider.companyName}
                  </span>
                  <span className={styles.small}>
                    Next free {insider.nextFree ? formatWhen(insider.nextFree) : 'not known'} IST.
                    Speaks{' '}
                    {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}.
                  </span>
                  <div className={styles.badges}>
                    {insider.isAtYourCompany ? (
                      <Badge tone="indigo">You have a match or pitch here</Badge>
                    ) : null}
                    {insider.topics.map((topic) => (
                      <Badge key={topic}>{TOPIC_LABEL[topic]}</Badge>
                    ))}
                  </div>
                </div>
                <ButtonLink
                  href={`/insiders/${insider.insiderId}`}
                  size="sm"
                  aria-label={`See times for ${insider.firstName}, ${insider.companyName}`}
                >
                  See times
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
        {filters.page > 1 || hasMore ? (
          <div className={styles.section}>
            <div className={styles.row}>
              {filters.page > 1 ? (
                <ButtonLink href={pageLink(filters.page - 1)} variant="quiet" size="sm">
                  Previous
                </ButtonLink>
              ) : null}
              {hasMore ? (
                <ButtonLink href={pageLink(filters.page + 1)} variant="quiet" size="sm">
                  Next
                </ButtonLink>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
