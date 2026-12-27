import type { Metadata } from 'next';
import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, OwnInterviewList } from '@/modules/interviews/components';
import { isPrepOn } from '@/modules/prep';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer, OwnOfferList } from '@/modules/offers/components';

export const metadata: Metadata = { title: 'Interviews and offers' };
export const dynamic = 'force-dynamic';

export default async function OffersPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [offers, interviews] = await Promise.all([
    listOwnOffers(user.id),
    listOwnInterviews(user.id),
  ]);
  return (
    <div className={styles.stack}>
      <Link href="/tracker" className={styles.back}>
        ← Tracker
      </Link>
      <Card>
        <CardHeader
          level={1}
          title="Interviews and offers"
          subtitle="Everything that follows a good reply, in one place."
        />
      </Card>
      <Card data-testid="offers-list">
        <CardHeader
          title="Offers"
          subtitle="What hiring teams offered you on Rolish, and offers you add yourself."
        />
        {offers.length > 0 ? (
          <OwnOfferList offers={offers} withTitle />
        ) : (
          <EmptyState title="No offers yet">
            Add one you received elsewhere to see what in it is fixed and what is not.
          </EmptyState>
        )}
        <div className={styles.section}>
          <AddOutsideOffer />
        </div>
      </Card>
      <Card data-testid="interviews-list">
        <CardHeader
          title="Interviews"
          subtitle="Times hiring teams proposed on Rolish, and interviews you add yourself. India time."
        />
        {interviews.length > 0 ? (
          <OwnInterviewList interviews={interviews} withTitle canPrepare={isPrepOn()} />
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
