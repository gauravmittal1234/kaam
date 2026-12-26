import type { Metadata } from 'next';
import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, OwnInterviewList } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Interviews and offers' };
export const dynamic = 'force-dynamic';

export default async function OffersPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const interviews = await listOwnInterviews(user.id);
  return (
    <div className={styles.stack}>
      <Link href="/tracker" className={styles.back}>
        ← Tracker
      </Link>
      <Card>
        <CardHeader
          level={1}
          title="Interviews"
          subtitle="Times hiring teams proposed on Rolish, and interviews you add yourself. India time."
        />
        {interviews.length > 0 ? (
          <OwnInterviewList interviews={interviews} withTitle />
        ) : (
          <EmptyState title="No interviews yet">
            When a hiring team proposes times, they appear here. Add ones you arranged elsewhere to
            keep them together.
          </EmptyState>
        )}
        <div className={styles.section}>
          <AddOutsideInterview />
        </div>
      </Card>
    </div>
  );
}
