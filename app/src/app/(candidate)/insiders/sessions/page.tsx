import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Card, CardHeader, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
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
  ExampleCall,
  InsidersClosed,
  insiderStyles as styles,
  meetStyles as meet,
  NetworkTabs,
  OtherFace,
  PeopleRows,
  startsIn,
  StatusBadge,
} from '@/modules/insiders/components';
import { formatPaise, LINK_OPENS_MINUTES, testMark } from '@/modules/insiders/constants';
import { FREE_CANCEL_HOURS } from '@/modules/insiders/policy';
import { formatTime, formatWhen } from '@/modules/insiders/schedule';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = { title: 'My sessions', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const whoOf = (session: SessionView) =>
  session.side === 'candidate'
    ? `${session.roleTitle}, ${shownName(session.companyName)}`
    : 'Booked with you as the insider';

/** The next one, as a ticket. */
function Next({ session, now }: { session: SessionView; now: Date }) {
  const line = rightNow(session, now);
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
        {line ? <p>{line}</p> : null}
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
          {formatWhen(session.startsAt)}
          <span className={phone.wide}>
            , {session.minutes} minutes. {whoOf(session)}
          </span>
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
        <p className={phone.wide}>{whoOf(session)}</p>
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

/** The one thing about the next session that is true right now. */
function rightNow(session: SessionView, now: Date): string | null {
  if (session.status !== 'confirmed') return null;
  if (session.side === 'insider') return 'Add the meeting link before you start.';
  if (now >= session.startsAt) return null;
  const until = new Date(session.startsAt.getTime() - FREE_CANCEL_HOURS * 60 * 60_000);
  return now < until
    ? `You can cancel until ${formatWhen(until)} for a full refund.`
    : `The meeting link appears at ${formatTime(new Date(session.startsAt.getTime() - LINK_OPENS_MINUTES * 60_000))}, once ${session.otherName} has added it.`;
}

export default async function SessionsPage() {
  const user = await requirePageUser('candidate');
  if (!(await getOpenings(user.id)).insiders) return <InsidersClosed />;
  const [{ upcoming, past: over }, { insiders }] = await Promise.all([
    listSessions(user.id),
    listInsiders(user.id, {}),
  ]);
  const waiting = over.filter((session) => session.canGiveFeedback);
  const past = over.filter((session) => !session.canGiveFeedback);
  const met = new Set([...upcoming, ...over].map((session) => session.insiderId));
  const others =
    over.length <= FEW
      ? insiders.filter((insider) => !met.has(insider.insiderId)).slice(0, FEW)
      : [];
  const logos = await getCompanyLogos(others.map((insider) => insider.companyId));
  const isOn = isBookingOn();
  const now = new Date();
  const [next, ...later] = upcoming;
  const soon = isOn
    ? 'A session appears here as soon as it is booked.'
    : 'Sessions will appear here once booking opens.';
  return (
    <Stack>
      <PageHeader title="My sessions" />
      <NetworkTabs current="/insiders" hasInsiders />
      {waiting.length > 0 ? (
        <ul className={meet.waits} aria-label="Waiting for you">
          {waiting.map((session) => (
            <li key={session.sessionId}>
              <OtherFace session={session} />
              <div>
                <p>How was your call with {session.otherName}?</p>
                <p>
                  {formatWhen(session.startsAt)}
                  <span className={phone.wide}>. {whoOf(session)}.</span>
                  {session.status === 'confirmed' ? ' Your answer closes the session.' : ''}
                </p>
              </div>
              <ButtonLink href={`/insiders/sessions/${session.sessionId}`}>
                <span className={phone.wide}>Say how it went</span>
                <span className={phone.phone}>Answer</span>
              </ButtonLink>
            </li>
          ))}
        </ul>
      ) : null}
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
      ) : over.length > 0 ? (
        <section className={styles.invite} aria-labelledby="none">
          <div>
            <h2 id="none">Nothing coming up</h2>
            <p>{soon}</p>
          </div>
          <ButtonLink href="/insiders" variant={waiting.length > 0 ? 'quiet' : 'primary'}>
            See insiders
          </ButtonLink>
        </section>
      ) : (
        <section className={meet.pair} aria-labelledby="none">
          <div>
            <h2 id="none">Nothing coming up</h2>
            <p>{soon} This is what one can give you.</p>
            <div className={meet.act}>
              <ButtonLink href="/insiders" variant="primary">
                See insiders
              </ButtonLink>
            </div>
          </div>
          <ExampleCall />
        </section>
      )}
      {past.length > 0 ? (
        <Card data-edge>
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
              {next || over.length > 0 ? 'Others you could talk to' : 'People you could talk to'}
            </h2>
            <Link href="/insiders">See all</Link>
          </header>
          <PeopleRows people={others} logos={logos} isBookingOn={isOn} mode={paymentsMode()} />
        </section>
      ) : null}
    </Stack>
  );
}
