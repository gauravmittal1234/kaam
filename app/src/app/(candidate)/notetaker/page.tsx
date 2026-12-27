import type { Metadata } from 'next';
import { ButtonLink, Card, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listNotes } from '@/modules/notetaker';
import {
  AutoRefresh,
  HowItWorks,
  isWaiting,
  NotesList,
  notetakerStyles as styles,
  SampleNote,
} from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotetakerPage() {
  const user = await requirePageUser('candidate');
  const items = await listNotes(user.id);
  if (items.length === 0) {
    return (
      <Stack>
        <PageHeader title="Interview notes" actions={<HowItWorks />} />
        <SampleNote />
        <div className={styles.lead}>
          <h2>No interviews recorded yet</h2>
          <p>After a recorded call, your own note looks like this one.</p>
          <ButtonLink href="/notetaker/connect" variant="primary">
            Set it up
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  return (
    <Stack>
      <PageHeader
        title="Interview notes"
        subtitle="Only you can see them."
        actions={
          <>
            <HowItWorks />
            <ButtonLink href="/notetaker/connect">Recorder</ButtonLink>
          </>
        }
      />
      <Card>
        <NotesList items={items} label="Your recordings" />
      </Card>
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Stack>
  );
}
