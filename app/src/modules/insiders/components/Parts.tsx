import Link from 'next/link';
import { Badge, Icon, type BadgeTone } from '@/components/ui';
import { PAYMENTS_NOT_LIVE, type SessionStatus } from '../constants';
import type { SessionView } from '../sessions';
import styles from './insiders.module.css';

const TABS = [
  { href: '/network', label: 'Your connections' },
  { href: '/insiders', label: 'Insiders' },
  { href: '/insiders/sessions', label: 'My sessions' },
  { href: '/insiders/offer', label: 'Be an insider' },
] as const;

/** The parts of Network: people you know, and people you can book. */
export function NetworkTabs({ current }: { current: (typeof TABS)[number]['href'] }) {
  return (
    <nav className={styles.tabs} aria-label="Network">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** On every screen that shows a price or a payout. */
export function TestMoney() {
  return (
    <p className={styles.testMoney} data-testid="payments-not-live">
      <Icon name="info" size="sm" />
      <span>{PAYMENTS_NOT_LIVE}</span>
    </p>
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
