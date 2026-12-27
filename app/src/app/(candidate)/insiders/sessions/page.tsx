import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Avatar,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isBookingOn, paymentsMode, listSessions, type SessionView } from '@/modules/insiders';
import {
  insiderStyles as styles,
  NetworkTabs,
  NotOpenYet,
  StatusBadge,
} from '@/modules/insiders/components';
import { formatWhen } from '@/modules/insiders/schedule';

export const metadata: Metadata = { title: 'My sessions', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

function Sessions({ label, sessions }: { label: string; sessions: SessionView[] }) {
  return (
    <ul className={styles.list} aria-label={label}>
      {sessions.map((session) => (
        <li key={session.sessionId}>
          <Avatar name={session.otherName} />
          <div className={styles.who}>
            <h3>
              <Link href={`/insiders/sessions/${session.sessionId}`}>
                {formatWhen(session.startsAt)} IST
              </Link>
            </h3>
            <span>
              {session.minutes} minutes with {session.otherName}
              {session.side === 'candidate' ? `, ${session.roleTitle}, ${session.companyName}` : ''}
            </span>
            <span className={styles.small}>
              {session.side === 'candidate' ? 'You booked this' : 'Booked with you as the insider'}
            </span>
          </div>
          <StatusBadge session={session} />
        </li>
      ))}
    </ul>
  );
}

export default async function SessionsPage() {
  const user = await requirePageUser('candidate');
  const { upcoming, past } = await listSessions(user.id);
  const isOn = isBookingOn();
  return (
    <Stack>
      <PageHeader
        title="My sessions"
        subtitle="Conversations you booked, and ones booked with you."
      />
      <NetworkTabs current="/insiders/sessions" isBookingOn={isOn} />
      <NotOpenYet mode={paymentsMode()} />
      <Card>
        {upcoming.length === 0 ? (
          <EmptyState
            art="interview"
            title="Nothing coming up"
            icon="calendar"
            action={<ButtonLink href="/insiders">See insiders</ButtonLink>}
          >
            {isOn
              ? 'A session appears here as soon as it is booked.'
              : 'Sessions will appear here once booking opens.'}
          </EmptyState>
        ) : (
          <>
            <CardHeader title="Coming up" />
            <Sessions label="Coming up" sessions={upcoming} />
          </>
        )}
      </Card>
      {past.length > 0 ? (
        <Card>
          <CardHeader title="Over" />
          <Sessions label="Over" sessions={past} />
        </Card>
      ) : null}
    </Stack>
  );
}
