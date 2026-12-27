import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Badge, CompanyMark, Icon, TabRow, type BadgeTone } from '@/components/ui';
import {
  PAYMENTS_NOTE,
  TOPIC_LABEL,
  type PaymentsMode,
  type SessionStatus,
  type Topic,
} from '../constants';
import { formatDate, formatTime, indiaDateOf } from '../schedule';
import type { SessionView } from '../sessions';
import styles from './insiders.module.css';

const TABS = [
  { href: '/network', label: 'Connections' },
  { href: '/insiders', label: 'Insiders' },
  { href: '/insiders/sessions', label: 'My sessions' },
  { href: '/insiders/offer', label: 'Be an insider' },
] as const;

/**
 * The parts of Network: people you know, and people you could talk to. While nobody can book,
 * Connections offers only the way to Insiders, and says that it is not open.
 */
export function NetworkTabs({
  current,
  isBookingOn,
}: {
  current: (typeof TABS)[number]['href'];
  isBookingOn: boolean;
}) {
  const tabs = isBookingOn || current !== '/network' ? TABS : TABS.slice(0, 2);
  return (
    <TabRow label="Network" current={current} className={styles.tabs}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? 'page' : undefined}
        >
          {tab.label}
          {tab.href === '/insiders' && current === '/network' && !isBookingOn ? (
            <small>Not open yet</small>
          ) : null}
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
export function NotOpenYet({ mode }: { mode: PaymentsMode }) {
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
        <strong>Booking is not open yet.</strong> {note}
      </span>
    </p>
  );
}

/** One person who can be talked to: the whole card opens them. Also what an insider previews. */
export function PersonCard({
  firstName,
  roleTitle,
  companyName,
  logo,
  about,
  topics,
  href,
  linkLabel,
  level: Title = 'h3',
  foot,
  ...rest
}: {
  firstName: string;
  roleTitle: string;
  companyName: string | null;
  logo?: string | null;
  about?: string;
  topics: Topic[];
  href?: string;
  linkLabel?: string;
  level?: 'h2' | 'h3' | 'p';
  foot: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <article className={styles.person} data-opens={href ? true : undefined} {...rest}>
      <div className={styles.personTop}>
        <Avatar name={firstName} size="xl" />
        {companyName ? <CompanyMark name={companyName} logo={logo} /> : null}
      </div>
      <Title className={styles.personName}>
        {href ? (
          <Link href={href} aria-label={linkLabel}>
            {firstName}
          </Link>
        ) : (
          firstName
        )}
      </Title>
      <p className={styles.personRole}>{roleTitle}</p>
      {companyName ? <p className={styles.small}>{companyName}</p> : null}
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
  const days = Math.round(hours / 24);
  return `In ${days} ${days === 1 ? 'day' : 'days'}`;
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
