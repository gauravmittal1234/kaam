import { ButtonLink, StatusPage } from '@/components/ui';

/** The same answer for one that does not exist and one that is someone else's. */
export default function ApplicationNotFound() {
  return (
    <StatusPage
      title="This application was not found"
      art="lost"
      action={
        <ButtonLink href="/tracker" variant="primary">
          Go to your applications
        </ButtonLink>
      }
    >
      The link may be wrong, or it may belong to another account.
    </StatusPage>
  );
}
