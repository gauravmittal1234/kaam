import type { Metadata } from 'next';
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  SelectField,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getOwnInsider, isBookingOn, listInsiders, paymentsMode } from '@/modules/insiders';
import {
  insiderStyles as styles,
  NetworkTabs,
  NotOpenYet,
  PersonCard,
} from '@/modules/insiders/components';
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
  const { insiders, hasMore, filters, companies } = await listInsiders(user.id, await searchParams);
  const own = await getOwnInsider(user.id);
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
  const logos = await getCompanyLogos(insiders.map((insider) => insider.companyId));
  const parts = [
    {
      title: 'Where you have a match or pitch',
      people: insiders.filter((insider) => insider.isAtYourCompany),
    },
    { title: 'At other companies', people: insiders.filter((insider) => !insider.isAtYourCompany) },
  ].filter((part) => part.people.length > 0);
  return (
    <Stack>
      <PageHeader
        title="Insiders"
        subtitle="A call with someone who works there. Referrals are never sold."
        actions={
          <ButtonLink href="/insiders/sessions" variant="quiet">
            <Icon name="calendar" size="sm" />
            My sessions
          </ButtonLink>
        }
      />
      <NetworkTabs current="/insiders" isBookingOn={isOn} />
      {isSoon ? (
        <Card data-testid="booking-off">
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
            Later you can book a call with somebody who works where you want to work. Nobody can be
            booked or paid yet.
          </EmptyState>
        </Card>
      ) : (
        <NotOpenYet mode={paymentsMode()} />
      )}
      {isOn && companies.length > 0 ? (
        <details className={styles.filter} open={Boolean(isFiltered)}>
          <summary>
            <Icon name="sliders" size="sm" />
            Filter
          </summary>
          <form method="get" aria-label="Filter insiders">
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
        </details>
      ) : null}
      {insiders.length === 0 && !isSoon ? (
        <Card>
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
              : 'People who work at companies on Rolish appear here once they say when they are free.'}
          </EmptyState>
        </Card>
      ) : null}
      {parts.map((part, index) => (
        <section key={part.title} className={styles.people} aria-labelledby={`people-${index}`}>
          <h2 id={`people-${index}`}>{part.title}</h2>
          <ul className={styles.grid}>
            {part.people.map((insider) => (
              <li key={insider.insiderId}>
                <PersonCard
                  data-testid="insider-row"
                  insiderId={insider.insiderId}
                  firstName={insider.firstName}
                  roleTitle={insider.roleTitle}
                  companyName={insider.companyName}
                  logo={logos.get(insider.companyId) ?? null}
                  about={insider.about}
                  topics={insider.topics}
                  href={`/insiders/${insider.insiderId}`}
                  linkLabel={`${isOn ? 'See times for' : 'See the profile of'} ${insider.firstName}, ${insider.companyName}`}
                  foot={
                    isOn && insider.nextFree ? (
                      <>
                        <span>
                          <strong>{formatWhen(insider.nextFree)}</strong>
                          <br />
                          Next free, IST
                        </span>
                        <span>
                          <strong>{formatPaise(cheapest(insider.sessionMinutes))}</strong>
                          <br />
                          and up
                        </span>
                      </>
                    ) : (
                      <span>
                        Speaks{' '}
                        {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
                      </span>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {filters.page > 1 || hasMore ? (
        <div className={styles.row}>
          {filters.page > 1 ? (
            <ButtonLink href={pageLink(filters.page - 1)}>Previous</ButtonLink>
          ) : null}
          {hasMore ? <ButtonLink href={pageLink(filters.page + 1)}>Next</ButtonLink> : null}
        </div>
      ) : null}
      <section className={styles.invite}>
        <div>
          <h2>{own ? 'You are an insider' : 'Know a company from the inside?'}</h2>
          <p>
            Planned payout: {formatPaise(SESSION_KINDS[0].payoutPaise)} for{' '}
            {SESSION_KINDS[0].minutes} minutes, {formatPaise(SESSION_KINDS[1].payoutPaise)} for{' '}
            {SESSION_KINDS[1].minutes}.
          </p>
        </div>
        <ButtonLink href="/insiders/offer">
          {own ? 'Your insider page' : 'Be an insider'}
        </ButtonLink>
      </section>
    </Stack>
  );
}

/** The price of the shortest session a person offers. */
const cheapest = (minutes: number[]) =>
  Math.min(
    ...SESSION_KINDS.filter((kind) => minutes.includes(kind.minutes)).map(
      (kind) => kind.pricePaise,
    ),
  );
