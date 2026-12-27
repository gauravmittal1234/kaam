import { ButtonLink, StatusPage } from '@/components/ui';

/** One answer for what does not exist, what was deleted, and what is someone else's. */
export default function NotesNotFound() {
  return (
    <StatusPage
      title="These notes are not here"
      art="nothing"
      action={
        <ButtonLink href="/notetaker" variant="primary">
          Go to interview notes
        </ButtonLink>
      }
    >
      The link may be wrong, or the recording was deleted.
    </StatusPage>
  );
}
