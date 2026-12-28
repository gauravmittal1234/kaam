import { ButtonLink, StatusPage } from '@/components/ui';

/** One answer for what does not exist, what was deleted, and what is someone else's. */
export default function NotesNotFound() {
  return (
    <StatusPage
      title="These interview notes were not found"
      art="lost"
      action={
        <ButtonLink href="/notetaker" variant="primary">
          Go to interview notes
        </ButtonLink>
      }
    >
      The link may be wrong, or you deleted the recording.
    </StatusPage>
  );
}
