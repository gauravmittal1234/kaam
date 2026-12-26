import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listNotes } from '@/modules/notetaker';
import { AutoRefresh, isWaiting, NotesList } from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotetakerPage() {
  const user = await requirePageUser('candidate');
  const items = await listNotes(user.id);
  return (
    <Card>
      <CardHeader
        level={1}
        title="Interview notes"
        subtitle="Transcripts and notes from interviews you recorded with the Rolish extension. Only you can see them."
        actions={
          items.length > 0 ? (
            <ButtonLink href="/notetaker/connect" size="sm" variant="quiet">
              Browsers
            </ButtonLink>
          ) : null
        }
      />
      {items.length === 0 ? (
        <EmptyState
          title="No interviews recorded yet"
          tall
          action={
            <ButtonLink href="/notetaker/connect" variant="primary">
              Set it up
            </ButtonLink>
          }
        >
          A small extension in Chrome or Edge records a call in your browser, after you have told
          the others. Rolish writes it up and then deletes the audio.
        </EmptyState>
      ) : (
        <NotesList items={items} label="Your recordings" />
      )}
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Card>
  );
}
