import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';

/** One answer for what does not exist, what was deleted, and what is someone else's. */
export default function NotesNotFound() {
  return (
    <Card>
      <CardHeader level={1} title="Not found" />
      <EmptyState
        title="These notes are not here"
        tall
        action={
          <ButtonLink href="/notetaker" variant="primary">
            Go to interview notes
          </ButtonLink>
        }
      >
        The link may be wrong, or the recording was deleted.
      </EmptyState>
    </Card>
  );
}
