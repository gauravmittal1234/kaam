import Link from 'next/link';
import { Badge, Icon, TabRow, type BadgeTone } from '@/components/ui';
import { PAYMENTS_NOT_LIVE, type SessionStatus } from '../constants';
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
          {tab.href === '/insiders' && !isBookingOn ? <small>Not open yet</small> : null}
        </Link>
      ))}
    </TabRow>
  );
}

/**
 * On every insiders screen. No payment is real: with the stand-in payment service a booking
 * can be tried and nobody is charged; without one, nothing can be booked at all.
 */
export function NotOpenYet({ isBookingOn }: { isBookingOn: boolean }) {
  return (
    <div
      className={styles.notOpen}
      role="note"
      data-testid={isBookingOn ? 'payments-not-live' : 'booking-off'}
    >
      <Icon name={isBookingOn ? 'info' : 'lock'} />
      <div>
        <strong>Booking is not open yet</strong>
        <p>
          {isBookingOn
            ? `This is a test. ${PAYMENTS_NOT_LIVE}`
            : 'Rolish cannot take payments, so nobody can book a session, pay for one or be paid for now.'}
        </p>
      </div>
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
