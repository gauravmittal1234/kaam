import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  PageHeader,
  Stack,
  type IconName,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import {
  isBookingOn,
  listInsiders,
  listSessions,
  paymentsMode,
  type SessionView,
} from '@/modules/insiders';
import {
  DateStub,
  InsiderGrid,
  InsidersClosed,
  insiderStyles as styles,
  NetworkTabs,
  OtherFace,
  startsIn,
  StatusBadge,
} from '@/modules/insiders/components';
import { formatPaise, testMark } from '@/modules/insiders/constants';
import { FREE_CANCEL_HOURS } from '@/modules/insiders/policy';
import { formatWhen } from '@/modules/insiders/schedule';
import { getOpenings } from '@/modules/openings';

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
          <OtherFace session={session} size="lg" />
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
          {testMark(paymentsMode())}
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
      <OtherFace session={session} />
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

/** One that is over: who, when, and how it ended. */
function Past({ session }: { session: SessionView }) {
  return (
    <li className={styles.pastRow}>
      <OtherFace session={session} />
      <div>
        <Link href={`/insiders/sessions/${session.sessionId}`}>{session.otherName}</Link>
        <p>{whoOf(session)}</p>
      </div>
      <p>
        {formatWhen(session.startsAt)}
        <span>{session.minutes} minutes</span>
      </p>
      <StatusBadge session={session} />
    </li>
  );
}

/** With a short history there is room for who to talk to next. */
const FEW = 3;

const AHEAD: Record<SessionView['side'], [IconName, string, string][]> = {
  candidate: [
    ['calendar', 'Before', `Cancel ${FREE_CANCEL_HOURS} hours or more ahead for a full refund.`],
    ['external', 'An hour before', 'The meeting link appears on the session’s page.'],
    ['chat', 'After', 'Say how it went. That closes the session.'],
  ],
  insider: [
    ['external', 'Before', 'Add the meeting link on the session’s page.'],
    ['calendar', 'If you cannot come', 'Ask to move it. They pick another time or cancel.'],
    ['rupee', 'After', 'The payout is added to your balance once it is settled.'],
  ],
};

/** What is left to do around the next session, in order. */
function Ahead({ side }: { side: SessionView['side'] }) {
  return (
    <ol className={styles.ahead} aria-label="What happens next">
      {AHEAD[side].map(([icon, when, what]) => (
        <li key={when}>
          <Icon name={icon} size="sm" />
          <p>
            <strong>{when}</strong>
            {what}
          </p>
        </li>
      ))}
    </ol>
  );
}

export default async function SessionsPage() {
  const user = await requirePageUser('candidate');
  if (!(await getOpenings(user.id)).insiders) return <InsidersClosed />;
  const [{ upcoming, past }, { insiders }] = await Promise.all([
    listSessions(user.id),
    listInsiders(user.id, {}),
  ]);
  const met = new Set([...upcoming, ...past].map((session) => session.insiderId));
  const others =
    past.length < FEW
      ? insiders.filter((insider) => !met.has(insider.insiderId)).slice(0, FEW)
      : [];
  const logos = await getCompanyLogos(others.map((insider) => insider.companyId));
  const isOn = isBookingOn();
  const now = new Date();
  const [next, ...later] = upcoming;
  return (
    <Stack>
      <PageHeader title="My sessions" />
      <NetworkTabs current="/insiders" hasInsiders />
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
            tall={past.length === 0 && others.length === 0}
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
      {next ? <Ahead side={next.side} /> : null}
      {past.length > 0 ? (
        <Card>
          <CardHeader title="Past sessions" />
          <ul className={styles.past} aria-label="Past sessions">
            {past.map((session) => (
              <Past key={session.sessionId} session={session} />
            ))}
          </ul>
        </Card>
      ) : null}
      {others.length > 0 ? (
        <section className={styles.people} aria-labelledby="others">
          <header className={styles.partHead}>
            <h2 id="others">
              {next || past.length > 0 ? 'Others you could talk to' : 'People you could talk to'}
            </h2>
            <Link href="/insiders">See all</Link>
          </header>
          <InsiderGrid people={others} logos={logos} isBookingOn={isOn} />
        </section>
      ) : null}
    </Stack>
  );
}
