import type { Metadata } from 'next';
import {
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  Frame,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listNotes } from '@/modules/notetaker';
import { AutoRefresh, HowItWorks, isWaiting, NotesList } from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotetakerPage() {
  const user = await requirePageUser('candidate');
  const items = await listNotes(user.id);
  return (
    <Stack>
      <PageHeader
        title="Interview notes"
        subtitle="Transcripts and notes from interviews you recorded. Only you can see them."
        actions={
          items.length > 0 ? (
            <ButtonLink href="/notetaker/connect">Connected browsers</ButtonLink>
          ) : undefined
        }
      />
      <Frame kind="rail" right={<HowItWorks />}>
        <Card>
          {items.length === 0 ? (
            <EmptyState
              title="No interviews recorded yet"
              icon="mic"
              tall
              action={
                <ButtonLink href="/notetaker/connect" variant="primary">
                  Set it up
                </ButtonLink>
              }
            >
              A small extension in Chrome or Edge records a call in your browser, after you have
              told the others.
            </EmptyState>
          ) : (
            <>
              <CardHeader title="Your recordings" />
              <NotesList items={items} label="Your recordings" />
            </>
          )}
        </Card>
      </Frame>
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Stack>
  );
}
