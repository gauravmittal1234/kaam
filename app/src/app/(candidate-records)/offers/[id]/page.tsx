import type { Metadata } from 'next';
import { CompanyLink } from '@/modules/company-pages/components/CompanyLink';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import {
  ActionBar,
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  Frame,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listCurrentApplications } from '@/modules/outreach';
import { writeDay } from '@/lib/india-time';
import { shortAmount } from '@/lib/rupees';
import { getCompanyLogos } from '@/modules/companies';
import { getOfferHelp } from '@/modules/negotiation';
import {
  AskBar,
  AskMessage,
  AskProvider,
  askSetup,
  CompareCard,
  SentCounter,
} from '@/modules/negotiation/components';
import { listOwnOffers } from '@/modules/offers';
import {
  AddOutsideOffer,
  AnswerOffer,
  OfferSheet,
  offerLine,
  OfferStateNotice,
  RemoveOutsideOffer,
} from '@/modules/offers/components';
import { breakdownOf } from '@/modules/offers/types';
import { PayCard } from '@/modules/pay/components';
import styles from './offer.module.css';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getOfferHelp(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).id);
  return { title: own ? 'Offer' : 'Offer not found' };
}

export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser('candidate');
  const help = await loadOwn((await params).id);
  if (!help) notFound();
  const { offer } = help;
  const [logos, newer, applications] = await Promise.all([
    getCompanyLogos([offer.companyId]),
    offer.status === 'replaced' && offer.pitchId
      ? listOwnOffers(user.id, { pitchId: offer.pitchId }).then((all) =>
          all.find(
            (each) => each.applicationId === offer.applicationId && each.status !== 'replaced',
          ),
        )
      : undefined,
    offer.source === 'outside' ? listCurrentApplications(user.id) : [],
  ]);
  const isOpen = offer.status === 'open';
  const isOutside = offer.source === 'outside';
  const canAccept = isOpen && !offer.isPastDue && !offer.isOnHold;
  const setup = isOpen ? askSetup(help) : null;
  const { total } = breakdownOf(offer);
  const answers = (
    <AnswerOffer offerId={offer.id} canAccept={canAccept} summary={offerLine(offer)} />
  );
  const head = (
    <header className={styles.head}>
      <BackLink href="/offers" label="Interviews and offers" />
      {/* The one thing that matters here: what is offered, by when, and the answer. */}
      <div className={styles.panel}>
        <div className={styles.name}>
          <CompanyMark name={offer.companyName} size="lg" logo={logos.get(offer.companyId ?? 0)} />
          <div>
            <h1>{offer.roleTitle}</h1>
            <p>
              <CompanyLink id={offer.companyId} name={offer.companyName} />
            </p>
          </div>
          {isOutside ? (
            <div className={styles.own}>
              <Badge>Added by you</Badge>
              <AddOutsideOffer current={offer} applications={applications} variant="ghost" />
              <RemoveOutsideOffer offerId={offer.id} />
            </div>
          ) : null}
        </div>
        <div className={styles.total}>
          {total ? (
            <>
              <p data-testid="offer-total">{shortAmount(total.amount, offer.currency)}</p>
              <span>{total.label}, before tax</span>
            </>
          ) : (
            <p>{offerLine(offer)}</p>
          )}
        </div>
        {isOpen && !isOutside ? (
          <div className={styles.answer}>
            {canAccept ? (
              <p>
                {offer.answerBy ? `Answer by ${writeDay(offer.answerBy)}` : 'No date to answer by'}
              </p>
            ) : null}
            <div>{answers}</div>
          </div>
        ) : isOpen && offer.answerBy && !offer.isPastDue ? (
          <div className={styles.answer}>
            <p>Answer by {writeDay(offer.answerBy)}</p>
          </div>
        ) : null}
      </div>
      <OfferStateNotice offer={offer} newerId={newer?.id ?? null} />
    </header>
  );
  const talk = (
    <ButtonLink
      href={`/messages/hiring/${offer.applicationId}`}
      variant={isOpen ? 'quiet' : 'primary'}
    >
      Ask the hiring team
    </ButtonLink>
  );
  if (!setup) {
    return (
      <Frame kind="single">
        {head}
        <Card className={styles.sheet}>
          <OfferSheet offer={offer} side="candidate" withTotal={false} />
        </Card>
        {isOutside ? null : <div>{talk}</div>}
      </Frame>
    );
  }
  return (
    <AskProvider setup={setup}>
      <Stack>
        {head}
        <div className={styles.cols}>
          {/* In the order of a phone: the bar, and right under it the message it writes. */}
          <Card>
            <AskBar />
          </Card>
          <div className={styles.message}>
            <AskMessage sent={<SentCounter help={help} />} />
          </div>
          <Card className={styles.sheet}>
            <OfferSheet offer={offer} side="candidate" withTotal={false} />
          </Card>
          <CompareCard help={help} />
          {help.pay ? <PayCard view={help.pay} title="Pay in postings" /> : null}
        </div>
        {isOutside ? null : <ActionBar isPhoneOnly>{answers}</ActionBar>}
      </Stack>
    </AskProvider>
  );
}
