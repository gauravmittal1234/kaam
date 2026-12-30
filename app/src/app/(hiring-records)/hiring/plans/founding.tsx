import { acceptFoundingAction, setFoundingNamingAction } from '@/app/actions/plans';
import { getFoundingOffer, loadReplies } from '@/modules/plans';
import { FoundingOfferCard } from '@/modules/plans/components';

/** The founding offer as this company has it. On the choosing page only while it can be taken. */
export async function founding(companyId: number, now: Date, { isOnlyOffer = false } = {}) {
  const offer = await getFoundingOffer(companyId, { now });
  if (!offer || (isOnlyOffer && offer.place)) return null;
  const replies = offer.place ? await loadReplies([companyId], { now }) : null;
  return (
    <FoundingOfferCard
      offer={offer}
      replies={replies?.get(companyId) ?? null}
      accept={acceptFoundingAction}
      setNaming={setFoundingNamingAction}
      now={now}
    />
  );
}
