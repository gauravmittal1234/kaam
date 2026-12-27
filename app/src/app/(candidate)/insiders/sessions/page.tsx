import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar, ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isBookingOn, listSessions, type SessionView } from '@/modules/insiders';
import {
  DateStub,
  insiderStyles as styles,
  NetworkTabs,
  startsIn,
  StatusBadge,
} from '@/modules/insiders/components';
import { formatPaise } from '@/modules/insiders/constants';
import { formatWhen } from '@/modules/insiders/schedule';

export const metadata: Metadata = { title: 'My sessions', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const whoOf = (session: SessionView) =>
  session.side === 'candidate'
    ? `${session.roleTitle}, ${session.companyName}`
    : 'Booked with you as the insider';

/** The next one, as a ticket. */
function Next({ session, now }: { session: SessionView; now: Date }) {
  const price = session.pricePaise ?? session.payoutPaise ?? 0;
  return (
    <li className={styles.ticket}>
      <DateStub startsAt={session.startsAt} countdown={startsIn(session.startsAt, now)} />
      <div className={styles.ticketIn}>
        <div className={styles.ticketWho}>
          <Avatar name={session.otherName} size="lg" />
          <div>
            <h3>{session.otherName}</h3>
            <p>{whoOf(session)}</p>
          </div>
          <StatusBadge session={session} />
        </div>
        <p className={styles.ticketLine}>
          <span className="visually-hidden">{formatWhen(session.startsAt)} IST. </span>
          {session.minutes} minutes, India time. {session.side === 'candidate' ? '' : 'You get '}
          {formatPaise(price)}
        </p>
        <div>
          <ButtonLink href={`/insiders/sessions/${session.sessionId}`} variant="primary">
            {session.status === 'held' ? 'Pay and book' : 'Open this session'}
          </ButtonLink>
        </div>
      </div>
    </li>
  );
}

function Slim({ session }: { session: SessionView }) {
  return (
    <li className={styles.slim}>
      <Avatar name={session.otherName} />
      <div>
        <Link href={`/insiders/sessions/${session.sessionId}`}>{session.otherName}</Link>
        <p className={styles.small}>
          {formatWhen(session.startsAt)}, {session.minutes} minutes. {whoOf(session)}
        </p>
      </div>
      <StatusBadge session={session} />
    </li>
  );
}

export default async function SessionsPage() {
  const user = await requirePageUser('candidate');
  const { upcoming, past } = await listSessions(user.id);
  const isOn = isBookingOn();
  const now = new Date();
  const [next, ...later] = upcoming;
  return (
    <Stack>
      <PageHeader title="My sessions" />
      <NetworkTabs current="/insiders/sessions" isBookingOn={isOn} />
      {next ? (
        <section className={styles.people} aria-labelledby="coming">
          <h2 id="coming" className="visually-hidden">
            Coming up
          </h2>
          <ul className={styles.sessions} aria-label="Coming up">
            <Next session={next} now={now} />
            {later.map((session) => (
              <Slim key={session.sessionId} session={session} />
            ))}
          </ul>
        </section>
      ) : (
        <Card>
          <EmptyState
            art="interview"
            title="Nothing coming up"
            icon="calendar"
            tall={past.length === 0}
            action={
              <ButtonLink href="/insiders" variant="primary">
                See insiders
              </ButtonLink>
            }
          >
            {isOn
              ? 'A session appears here as soon as it is booked.'
              : 'Sessions will appear here once booking opens.'}
          </EmptyState>
        </Card>
      )}
      {past.length > 0 ? (
        <section className={styles.people} aria-labelledby="over">
          <h2 id="over" className={styles.partTitle}>
            Over
          </h2>
          <ul className={styles.sessions} aria-label="Over">
            {past.map((session) => (
              <Slim key={session.sessionId} session={session} />
            ))}
          </ul>
        </section>
      ) : null}
    </Stack>
  );
}
