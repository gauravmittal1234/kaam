import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  CompanyMark,
  Icon,
  PageHeader,
  Stack,
  TabRow,
  type BadgeTone,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import {
  PAYMENTS_NOTE,
  TOPIC_LABEL,
  type PaymentsMode,
  type SessionStatus,
  type Topic,
} from '../constants';
import { formatDate, formatTime, indiaDateOf } from '../schedule';
import type { SessionView } from '../sessions';
import { InsiderFace } from './Face';
import { ExampleCall } from './ExampleCall';
import styles from './insiders.module.css';
import meet from './meet.module.css';

const TABS = [
  { href: '/network', label: 'Connections' },
  { href: '/groups', label: 'Groups' },
  { href: '/insiders', label: 'Insiders' },
] as const;

/** The parts of Network, the same on every page of each. Insiders only once it is open for them. */
export function NetworkTabs({
  current,
  hasInsiders,
}: {
  current: (typeof TABS)[number]['href'];
  hasInsiders: boolean;
}) {
  return (
    <TabRow label="Network" current={current} className={styles.tabs}>
      {TABS.filter((tab) => hasInsiders || tab.href !== '/insiders').map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </TabRow>
  );
}

/**
 * One small line, wherever a price is shown or something is booked. No payment is real: with the
 * stand-in payment service a booking can be tried and nobody is charged; without one, nothing can
 * be booked at all.
 */
export function NotOpenYet({
  mode,
  isShort,
  isBooking,
}: {
  mode: PaymentsMode;
  /** Where people are only looked at: the one line. The rest is said before anything is booked. */
  isShort?: boolean;
  /** Over the times themselves, which can be tried: that it is a test, and what that means. */
  isBooking?: boolean;
}) {
  const note = PAYMENTS_NOTE[mode];
  if (!note) return null;
  const isOff = mode === 'off';
  return (
    <p
      className={styles.notOpen}
      role="note"
      data-testid={isOff ? 'booking-off' : 'payments-not-live'}
    >
      <Icon name={isOff ? 'lock' : 'info'} size="sm" />
      <span>
        {isBooking ? null : <strong>Booking is not open yet.</strong>}
        {isShort ? null : ` ${note}`}
      </span>
    </p>
  );
}

/** All there is to see for somebody with a link while booking is shut: what a call will give. */
export function InsidersClosed() {
  return (
    <Stack>
      <PageHeader back={{ href: '/network', label: 'Network' }} title="Insiders" />
      <section className={meet.pair} data-testid="booking-off" aria-labelledby="closed">
        <div>
          <h2 id="closed">Insider calls are not open yet</h2>
          <p>
            Later you can book a call with somebody who works where you want to work. For now, see
            who you know there already.
          </p>
          <div className={meet.act}>
            <ButtonLink href="/network" variant="primary">
              Open your network
            </ButtonLink>
          </div>
        </div>
        <ExampleCall />
      </section>
    </Stack>
  );
}

/** What candidates see of an insider, for the insider to look at. */
export function PersonCard({
  insiderId = 0,
  firstName,
  roleTitle,
  companyName,
  logo,
  about,
  topics,
  level: Title = 'h3',
  foot,
  ...rest
}: {
  /** Picks the drawing. Left out before there is a profile. */
  insiderId?: number;
  firstName: string;
  roleTitle: string;
  companyName: string | null;
  logo?: string | null;
  about?: string;
  topics: Topic[];
  level?: 'h2' | 'h3' | 'p';
  foot: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <article className={styles.person} {...rest}>
      <div className={styles.personTop}>
        <InsiderFace id={insiderId} />
        {companyName ? <CompanyMark name={companyName} logo={logo} /> : null}
      </div>
      <Title className={styles.personName}>{firstName}</Title>
      <p className={styles.personRole}>{roleTitle}</p>
      {companyName ? <p className={styles.small}>{shownName(companyName)}</p> : null}
      {about ? <p className={styles.personAbout}>{about}</p> : null}
      {topics.length > 0 ? (
        <ul className={styles.asks} aria-label="Ask about">
          {topics.slice(0, 2).map((topic) => (
            <li key={topic}>{TOPIC_LABEL[topic]}</li>
          ))}
          {topics.length > 2 ? <li>{topics.length - 2} more</li> : null}
        </ul>
      ) : null}
      <div className={styles.personFoot}>{foot}</div>
    </article>
  );
}

/** Rules that some people want to read in full, folded. The one that counts now stands outside. */
export function Rules({ label, lines }: { label: string; lines: readonly string[] }) {
  return (
    <details className={styles.how}>
      <summary>
        {label}
        <Icon name="down" size="sm" />
      </summary>
      <ul className={styles.policy}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  );
}

/** How far away a start is, in the largest unit that says it: "In 3 days". */
export function startsIn(startsAt: Date, now: Date): string | null {
  const minutes = Math.round((startsAt.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `In ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `In ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  // Counted in dates, as people do: tomorrow evening is tomorrow, not "in 2 days".
  const days = Math.round(
    (Date.parse(indiaDateOf(startsAt)) - Date.parse(indiaDateOf(now))) / (24 * 60 * 60_000),
  );
  return days <= 1 ? 'Tomorrow' : `In ${days} days`;
}

/** The date torn off the side of a ticket. */
export function DateStub({ startsAt, countdown }: { startsAt: Date; countdown: string | null }) {
  const [weekday, day, month] = formatDate(indiaDateOf(startsAt)).split(' ');
  return (
    <div className={styles.stub}>
      <span aria-hidden="true">{weekday}</span>
      <strong aria-hidden="true">{day}</strong>
      <span aria-hidden="true">{month}</span>
      <p aria-hidden="true">{formatTime(startsAt)}</p>
      {countdown ? <em>{countdown}</em> : null}
    </div>
  );
}

const STATUS: Record<SessionStatus, [string, BadgeTone]> = {
  held: ['Waiting for payment', 'amber'],
  expired: ['Not booked', 'neutral'],
  confirmed: ['Booked', 'indigo'],
  completed: ['Done', 'green'],
  cancelled: ['Cancelled', 'neutral'],
  candidate_no_show: ['Candidate did not come', 'red'],
  insider_no_show: ['Insider did not come', 'red'],
};

export function StatusBadge({ session }: { session: Pick<SessionView, 'status'> }) {
  const [label, tone] = STATUS[session.status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** The other person in a session: an insider is drawn, a candidate has their letters. */
export function OtherFace({
  session,
  size = 'md',
}: {
  session: Pick<SessionView, 'side' | 'insiderId' | 'otherName'>;
  size?: 'md' | 'lg';
}) {
  return session.side === 'candidate' ? (
    <InsiderFace id={session.insiderId} size={size} />
  ) : (
    <Avatar name={session.otherName} size={size} />
  );
}
