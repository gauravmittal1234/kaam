import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';

/** The same answer for a record that does not exist and one that is someone else's. */
export default function RecordNotFound() {
  return (
    <Card>
      <CardHeader level={1} title="Not found" />
      <EmptyState
        art="nothing"
        title="This pitch was not found"
        tall
        action={
          <ButtonLink href="/pitches" variant="primary">
            Go to your pitches
          </ButtonLink>
        }
      >
        The link may be wrong, or the pitch may belong to another account.
      </EmptyState>
    </Card>
  );
}
