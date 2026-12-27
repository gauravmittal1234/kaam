import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for a record that does not exist and one that is someone else's. */
export default function RecordNotFound() {
  return (
    <StatusPage
      title="This pitch was not found"
      art="nothing"
      action={
        <ButtonLink href="/pitches" variant="primary">
          Go to your pitches
        </ButtonLink>
      }
    >
      The link may be wrong, or the pitch may belong to another account.
    </StatusPage>
  );
}
