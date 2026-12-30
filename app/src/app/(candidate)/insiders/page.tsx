import type { Metadata } from 'next';
import { ButtonLink, Icon, PageHeader, Stack, Tucked } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getOwnInsider, isBookingOn, listInsiders, paymentsMode } from '@/modules/insiders';
import {
  ExampleCall,
  FindInsiders,
  InsidersClosed,
  insiderStyles as styles,
  meetStyles as meet,
  NetworkTabs,
  NotOpenYet,
  PeopleRows,
} from '@/modules/insiders/components';
import { formatPaise, SESSION_KINDS } from '@/modules/insiders/constants';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = { title: 'Insiders', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function InsidersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  if (!(await getOpenings(user.id)).insiders) return <InsidersClosed />;
  const { insiders, hasMore, filters, companies } = await listInsiders(user.id, await searchParams);
  const own = await getOwnInsider(user.id);
  const isOn = isBookingOn();
  const mode = paymentsMode();
  const isFiltered =
    filters.companyId || filters.topic || filters.language || filters.minutes || filters.mine;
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
      short: 'At your companies',
      people: insiders.filter((insider) => insider.isAtYourCompany),
    },
    {
      title: 'At other companies',
      short: 'At others',
      people: insiders.filter((insider) => !insider.isAtYourCompany),
    },
  ].filter((part) => part.people.length > 0);
  return (
    <Stack>
      <PageHeader
        title="Insiders"
        subtitle="A call with someone who works there. Referrals are never sold."
        actions={
          <Tucked label="More about insiders">
            <ButtonLink href="/insiders/sessions" variant="quiet">
              <Icon name="calendar" size="sm" />
              My sessions
            </ButtonLink>
          </Tucked>
        }
      />
      <NetworkTabs current="/insiders" hasInsiders />
      <NotOpenYet mode={mode} isShort />
      {isOn && companies.length > 0 ? (
        <FindInsiders
          filters={filters}
          companies={companies}
          found={hasMore || filters.page > 1 ? null : insiders.length}
        />
      ) : null}
      {insiders.length > 0 ? null : isFiltered ? (
        <section className={styles.invite} aria-labelledby="none">
          <div>
            <h2 id="none">Nobody fits all of that</h2>
            <p className={phone.wide}>Let one thing go, or see everyone.</p>
          </div>
          <ButtonLink href="/insiders">See everyone</ButtonLink>
        </section>
      ) : (
        <section className={meet.pair} aria-labelledby="none">
          <div>
            <h2 id="none">No insiders yet</h2>
            <p className={phone.wide}>
              People who work at companies on Rolish appear here once they say when they are free.
              This is what a call with one gives you.
            </p>
          </div>
          <ExampleCall />
        </section>
      )}
      {parts.map((part, index) => (
        <section key={part.title} className={styles.people} aria-labelledby={`people-${index}`}>
          <h2 id={`people-${index}`}>
            <span className={phone.wide}>{part.title}</span>
            <span className={phone.phone}>{part.short}</span>
          </h2>
          <PeopleRows
            people={part.people}
            logos={logos}
            isBookingOn={isOn}
            mode={mode}
            topic={filters.topic}
          />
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
      {insiders.length > 0 && !isFiltered && filters.page === 1 ? (
        <section className={`${meet.pair} ${phone.wide}`} aria-labelledby="gives">
          <div>
            <h2 id="gives">What a call gives you</h2>
            <p>
              The part a job post leaves out, from someone who is there every day. In{' '}
              {SESSION_KINDS[0].minutes} or {SESSION_KINDS[1].minutes} minutes, with questions you
              choose.
            </p>
          </div>
          <ExampleCall />
        </section>
      ) : null}
      <section className={styles.invite}>
        <div>
          <h2>{own ? 'You are an insider' : 'Know a company from the inside?'}</h2>
          <p className={phone.wide}>
            You set your price. At the usual one you get {formatPaise(SESSION_KINDS[0].payoutPaise)}{' '}
            for {SESSION_KINDS[0].minutes} minutes, {formatPaise(SESSION_KINDS[1].payoutPaise)} for{' '}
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
