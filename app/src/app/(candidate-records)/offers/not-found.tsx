import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for one that does not exist and one that is someone else's. */
export default function OfferNotFound() {
  return (
    <StatusPage
      title="This offer was not found"
      art="lost"
      action={
        <ButtonLink href="/offers" variant="primary">
          Go to interviews and offers
        </ButtonLink>
      }
    >
      The link may be wrong, or the offer may belong to another account.
    </StatusPage>
  );
}
