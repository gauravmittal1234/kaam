import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for one that does not exist and one that is someone else's. */
export default function ConversationNotFound() {
  return (
    <StatusPage
      title="This conversation was not found"
      art="lost"
      action={
        <ButtonLink href="/messages" variant="primary">
          Go to your messages
        </ButtonLink>
      }
    >
      The link may be wrong, or it may belong to another account.
    </StatusPage>
  );
}
