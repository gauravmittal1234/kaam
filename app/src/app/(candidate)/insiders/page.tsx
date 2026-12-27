import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  PageHeader,
  SelectField,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isBookingOn, paymentsMode, listInsiders } from '@/modules/insiders';
import { insiderStyles as styles, NetworkTabs, NotOpenYet } from '@/modules/insiders/components';
import {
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
  const isOn = isBookingOn();
  const isFiltered =
    filters.companyId || filters.topic || filters.language || filters.minutes || filters.mine;
  // Nothing to book and nobody to see: one card says so, not three.
  const isSoon = !isOn && !isFiltered && insiders.length === 0;
  const pageLink = (page: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, page })) {
      if (value !== null) query.set(key, String(value));
    }
    return `/insiders?${query}`;
  };
  return (
    <Stack>
      <PageHeader
        title="Insiders"
        subtitle="Conversations with people who work at a company, about the team, the role and how interviews run there."
      />
      <NetworkTabs current="/insiders" isBookingOn={isOn} />
      {isSoon ? null : <NotOpenYet mode={paymentsMode()} />}
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardHeader title="How it will work" />
              <CardBody className={styles.cardStack}>
                <p>
                  Rolish sets the price and sells the session. Planned prices:{' '}
                  {SESSION_KINDS.map(
                    (kind) => `${formatPaise(kind.pricePaise)} for ${kind.minutes} minutes`,
                  ).join(', ')}
                  .
                </p>
                <p>
                  <strong>Referrals are never sold.</strong> You would pay for a conversation, not
                  for a referral, an interview or a job.
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Know a company from the inside?" />
              <CardBody className={styles.cardStack}>
                <p>
                  Set up a profile to talk to candidates about where you work. Nobody can book or
                  pay you until booking opens.
                </p>
                <div>
                  <ButtonLink href="/insiders/offer" size="sm">
                    Be an insider
                  </ButtonLink>
                </div>
              </CardBody>
            </Card>
          </>
        }
      >
        <Card>
          {isOn && companies.length > 0 ? (
            <form className={styles.filterForm} method="get" aria-label="Filter insiders">
              <div className={styles.filters}>
                <SelectField
                  label="Company"
                  name="companyId"
                  defaultValue={filters.companyId ?? ''}
                >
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
          {isSoon ? (
            <div data-testid="booking-off">
              <EmptyState
                art="interview"
                icon="people"
                title="Booking is not open yet"
                tall
                action={
                  <ButtonLink href="/matches" variant="primary">
                    See your jobs
                  </ButtonLink>
                }
              >
                Later you can book a call with somebody who works where you want to work. Nobody can
                be booked or paid yet.
              </EmptyState>
            </div>
          ) : insiders.length === 0 ? (
            <EmptyState
              art="groups"
              title={isFiltered ? 'No insider fits these filters' : 'No insiders yet'}
              icon="people"
              action={
                isFiltered ? <ButtonLink href="/insiders">Clear filters</ButtonLink> : undefined
              }
            >
              {isFiltered
                ? 'Try another company or topic, or clear the filters.'
                : 'People who work at companies on Rolish appear here once they set up a profile and say when they are free.'}
            </EmptyState>
          ) : (
            <ul className={styles.list} aria-label={`${total} insiders`}>
              {insiders.map((insider) => (
                <li key={insider.insiderId} data-testid="insider-row">
                  <Avatar name={insider.firstName} size="lg" />
                  <div className={styles.who}>
                    <h2>
                      <Link href={`/insiders/${insider.insiderId}`}>{insider.firstName}</Link>
                    </h2>
                    <p>
                      {insider.roleTitle}, {insider.companyName}
                    </p>
                    <p className={styles.small}>
                      {isOn && insider.nextFree
                        ? `Next free ${formatWhen(insider.nextFree)} IST. `
                        : ''}
                      Speaks{' '}
                      {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
                    </p>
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
                    aria-label={`${isOn ? 'See times for' : 'See the profile of'} ${insider.firstName}, ${insider.companyName}`}
                  >
                    {isOn ? 'See times' : 'See profile'}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          )}
          {filters.page > 1 || hasMore ? (
            <div className={styles.section}>
              <div className={styles.row}>
                {filters.page > 1 ? (
                  <ButtonLink href={pageLink(filters.page - 1)} size="sm">
                    Previous
                  </ButtonLink>
                ) : null}
                {hasMore ? (
                  <ButtonLink href={pageLink(filters.page + 1)} size="sm">
                    Next
                  </ButtonLink>
                ) : null}
              </div>
            </div>
          ) : null}
        </Card>
      </Frame>
    </Stack>
  );
}
