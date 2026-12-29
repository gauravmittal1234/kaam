import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  EmptyState,
  Icon,
  PageHeader,
  Stack,
  TabRow,
  type BadgeTone,
} from '@/components/ui';
import type { InsiderCard } from '../browse';
import {
  formatPaise,
  LANGUAGE_LABEL,
  PAYMENTS_NOTE,
  SESSION_KINDS,
  TOPIC_LABEL,
  type PaymentsMode,
  type SessionStatus,
  type Topic,
} from '../constants';
import { formatDate, formatTime, formatWhen, indiaDateOf } from '../schedule';
import type { SessionView } from '../sessions';
import { InsiderFace } from './Face';
import styles from './insiders.module.css';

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

/** All there is to see for somebody with a link while booking is shut: one calm card. */
export function InsidersClosed() {
  return (
    <Stack>
      <PageHeader back={{ href: '/network', label: 'Network' }} title="Insiders" />
      <Card data-testid="booking-off">
        <EmptyState
          art="interview"
          icon="people"
          title="Insider calls are not open yet"
          tall
          action={
            <ButtonLink href="/network" variant="primary">
              Open your network
            </ButtonLink>
          }
        >
          Later you can book a call with somebody who works where you want to work. For now, see who
          you know there already.
        </EmptyState>
      </Card>
    </Stack>
  );
}

/** One person who can be talked to: the whole card opens them. Also what an insider previews. */
export function PersonCard({
  insiderId = 0,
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
  /** Picks the drawing. Left out before there is a profile. */
  insiderId?: number;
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
        <InsiderFace id={insiderId} />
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

/** The price of the shortest session a person offers. */
const cheapest = (minutes: number[]) =>
  Math.min(
    ...SESSION_KINDS.filter((kind) => minutes.includes(kind.minutes)).map(
      (kind) => kind.pricePaise,
    ),
  );

/** People to talk to, as cards: a row each on a phone. */
export function InsiderGrid({
  people,
  logos,
  isBookingOn,
  label,
}: {
  people: InsiderCard[];
  logos: ReadonlyMap<number, string>;
  isBookingOn: boolean;
  label?: string;
}) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {people.map((insider) => (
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
            linkLabel={`${isBookingOn ? 'See times for' : 'See the profile of'} ${insider.firstName}, ${insider.companyName}`}
            foot={
              isBookingOn && insider.nextFree ? (
                <>
                  <span>
                    <strong>{formatWhen(insider.nextFree)}</strong> <span>Next free, IST</span>
                  </span>
                  <span>
                    <strong>{formatPaise(cheapest(insider.sessionMinutes))}</strong>{' '}
                    <span>and up</span>
                  </span>
                </>
              ) : (
                <span>
                  Speaks {insider.languages.map((language) => LANGUAGE_LABEL[language]).join(', ')}
                </span>
              )
            }
          />
        </li>
      ))}
    </ul>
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
