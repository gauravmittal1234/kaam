import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { panelStyles as styles } from '@/components/forms';
import { ButtonLink, Card, CardBody, CardHeader, Frame, PageHeader, Stack } from '@/components/ui';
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
  const isOpen = offer.status === 'open';
  const canAccept = isOpen && !offer.isPastDue && !offer.isOnHold;
  const head = (
    <>
      <PageHeader
        back={{ href: '/offers', label: 'Interviews and offers' }}
        title={offer.roleTitle}
        subtitle={offer.companyName}
      />
      <OfferStateNotice offer={offer} newerId={newer?.id ?? null} />
    </>
  );
  return (
    <Stack>
      {isOpen ? head : null}
      <Frame
        kind={isOpen ? 'work' : 'single'}
        right={
          isOpen ? (
            <>
              <CompareCard help={help} />
              {help.pay ? <PayCard view={help.pay} /> : null}
            </>
          ) : undefined
        }
      >
        {isOpen ? null : head}
        <Card>
          <CardHeader title={offer.source === 'outside' ? 'Your offer' : 'What they offer'} />
          <OfferSheet offer={offer} side="candidate" />
        </Card>
        <Card>
          <CardHeader
            title="What you can do"
            subtitle={
              offer.source === 'outside'
                ? 'Only you see this offer. Answer the company the way they wrote to you.'
                : canAccept
                  ? 'You can ask a question, or ask for more, before you answer.'
                  : undefined
            }
          />
          <CardBody className={styles.row}>
            {offer.source === 'outside' ? (
              <>
                <AddOutsideOffer current={offer} />
                <RemoveOutsideOffer offerId={offer.id} />
              </>
            ) : (
              <>
                {isOpen ? (
                  <AnswerOffer
                    offerId={offer.id}
                    canAccept={canAccept}
                    summary={offerLine(offer)}
                  />
                ) : null}
                <ButtonLink href={`/messages/hiring/${offer.applicationId}`} size="sm">
                  Ask the hiring team
                </ButtonLink>
              </>
            )}
          </CardBody>
        </Card>
        {isOpen ? <CounterCard help={help} /> : null}
      </Frame>
    </Stack>
  );
}
