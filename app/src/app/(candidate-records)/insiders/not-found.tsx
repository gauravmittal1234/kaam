import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';

/** One answer for what does not exist, what is not the caller's, and an insider they may not see. */
export default function InsiderNotFound() {
  return (
    <Card>
      <CardHeader level={1} title="Not found" />
      <EmptyState
        title="This is not here"
        tall
        action={
          <ButtonLink href="/insiders" variant="primary">
            Go to insiders
          </ButtonLink>
        }
      >
        The link may be wrong, or the insider may have stopped offering sessions.
      </EmptyState>
    </Card>
  );
}
