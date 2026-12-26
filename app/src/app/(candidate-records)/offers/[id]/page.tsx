import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { panelStyles as styles } from '@/components/forms';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getOfferHelp } from '@/modules/negotiation';
import { CompareCard, CounterCard } from '@/modules/negotiation/components';
import { listOwnOffers } from '@/modules/offers';
import {
  AddOutsideOffer,
  AnswerOffer,
  OfferSheet,
  offerLine,
  OfferStateNotice,
  RemoveOutsideOffer,
} from '@/modules/offers/components';
import { PayCard } from '@/modules/pay/components';

export const metadata: Metadata = { title: 'Offer' };
export const dynamic = 'force-dynamic';

export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser('candidate');
  const { id: rawId } = await params;
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // Only the caller's own offer is ever loaded. Anyone else's is the same as none.
  const help = id && id <= 2_147_483_647 ? await getOfferHelp(user.id, id) : null;
  if (!help) notFound();
  const { offer } = help;
  const newer =
    offer.status === 'replaced' && offer.pitchId
      ? (await listOwnOffers(user.id, { pitchId: offer.pitchId })).find(
          (each) => each.applicationId === offer.applicationId && each.status !== 'replaced',
        )
      : undefined;
  return (
    <div className={styles.stack}>
      <Link href="/offers" className={styles.back}>
        ← Interviews and offers
      </Link>
      <OfferStateNotice offer={offer} newerId={newer?.id ?? null} />
      <Card>
        <CardHeader level={1} title={offer.roleTitle} subtitle={offer.companyName} />
        <OfferSheet offer={offer} side="candidate" />
        <div className={styles.section}>
          <div className={styles.row}>
            {offer.source === 'outside' ? (
              <>
                <AddOutsideOffer current={offer} />
                <RemoveOutsideOffer offerId={offer.id} />
              </>
            ) : (
              <>
                {offer.status === 'open' ? (
                  <AnswerOffer
                    offerId={offer.id}
                    canAccept={!offer.isPastDue && !offer.isOnHold}
                    summary={offerLine(offer)}
                  />
                ) : null}
                <ButtonLink href={`/messages/hiring/${offer.applicationId}`} size="sm">
                  Ask the hiring team
                </ButtonLink>
              </>
            )}
          </div>
        </div>
      </Card>
      {offer.status === 'open' ? (
        <div className={styles.split}>
          <CounterCard help={help} />
          <div className={styles.stack}>
            <CompareCard help={help} />
            {help.pay ? <PayCard view={help.pay} /> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
