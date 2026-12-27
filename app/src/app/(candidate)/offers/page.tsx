import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader, EmptyState, Frame, PageHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, OwnInterviewList } from '@/modules/interviews/components';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer, OwnOfferList } from '@/modules/offers/components';
import { AddElsewhere } from '@/modules/outreach/components';
import { isPrepOn } from '@/modules/prep';

export const metadata: Metadata = { title: 'Interviews and offers' };
export const dynamic = 'force-dynamic';

export default async function OffersPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [offers, interviews] = await Promise.all([
    listOwnOffers(user.id),
    listOwnInterviews(user.id),
  ]);
  const logos = await getCompanyLogos(offers.map((offer) => offer.companyId));
  const isAhead = (item: (typeof interviews)[number]) =>
    item.status !== 'cancelled' && !item.hasStarted;
  const ahead = interviews.filter(isAhead);
  const earlier = interviews.filter((item) => !isAhead(item));
  return (
    <Frame kind="single">
      <PageHeader
        back={{ href: '/tracker', label: 'Applications' }}
        title="Interviews and offers"
        subtitle={
          offers.length + interviews.length > 0
            ? 'Everything that follows a good reply. Times are in India time.'
            : undefined
        }
      />
      {offers.length === 0 && interviews.length === 0 ? (
        <Card>
          <EmptyState
            art="interview"
            title="Nothing booked or offered yet"
            icon="calendar"
            action={<ButtonLink href="/tracker">See your applications</ButtonLink>}
          >
            When a hiring team on Rolish proposes times or makes you an offer, you answer it here.
          </EmptyState>
        </Card>
      ) : null}
      {offers.length > 0 ? (
        <Card data-testid="offers-list">
          <CardHeader title="Offers" />
          <OwnOfferList offers={offers} withTitle logos={logos} />
        </Card>
      ) : null}
      {ahead.length > 0 ? (
        <Card data-testid="interviews-list">
          <CardHeader title="Interviews" />
          <OwnInterviewList interviews={ahead} withTitle canPrepare={isPrepOn()} />
        </Card>
      ) : null}
      <AddElsewhere interview={<AddOutsideInterview />} offer={<AddOutsideOffer />} />
      {earlier.length > 0 ? (
        <Card>
          <CardHeader title="Past and cancelled interviews" />
          <OwnInterviewList interviews={earlier} withTitle />
        </Card>
      ) : null}
    </Frame>
  );
}
