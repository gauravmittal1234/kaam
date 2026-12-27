import { ButtonLink, Card, EmptyState, Frame, PageHeader } from '@/components/ui';

/** One answer for what does not exist, what was deleted, and what is someone else's. */
export default function NotesNotFound() {
  return (
    <Frame kind="single">
      <PageHeader title="Interview notes" />
      <Card>
        <EmptyState
          art="nothing"
          title="These notes are not here"
          icon="search"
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
    </Frame>
  );
}
