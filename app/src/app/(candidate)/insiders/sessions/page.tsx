import type { Metadata } from 'next';
import Link from 'next/link';
import { Avatar, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listSessions, type SessionView } from '@/modules/insiders';
import { insiderStyles as styles, NetworkTabs, StatusBadge } from '@/modules/insiders/components';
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
            <Link href={`/insiders/sessions/${session.sessionId}`}>
              {formatWhen(session.startsAt)} IST
            </Link>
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
  return (
    <div className={styles.stack}>
      <NetworkTabs current="/insiders/sessions" />
      <Card>
        <CardHeader
          level={1}
          title="My sessions"
          subtitle="Conversations you booked, and ones booked with you."
        />
        {upcoming.length === 0 ? (
          <EmptyState
            title="Nothing coming up"
            action={<ButtonLink href="/insiders">Find an insider</ButtonLink>}
          >
            A session appears here as soon as it is booked.
          </EmptyState>
        ) : (
          <Sessions label="Coming up" sessions={upcoming} />
        )}
      </Card>
      {past.length > 0 ? (
        <Card>
          <CardHeader title="Over" />
          <Sessions label="Over" sessions={past} />
        </Card>
      ) : null}
    </div>
  );
}
