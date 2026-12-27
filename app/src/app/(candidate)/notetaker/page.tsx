import type { Metadata } from 'next';
import { Badge, ButtonLink, Card, PageHeader, Stack } from '@/components/ui';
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
        <section className={styles.first}>
          <div>
            <Badge tone="amber">Not open yet</Badge>
            <h2>No interviews recorded yet</h2>
            <p>
              The recorder cannot be added today. When it opens, each call you record becomes a note
              like the one below.
            </p>
          </div>
          <ButtonLink href="/prep" variant="primary">
            Prepare for an interview
          </ButtonLink>
        </section>
        <SampleNote />
      </Stack>
    );
  }
  return (
    <Stack>
      <PageHeader
        title="Interview notes"
        subtitle="Only you can see them."
        actions={<HowItWorks />}
      />
      <Card>
        <NotesList items={items} label="Your recordings" />
      </Card>
      <section className={styles.first}>
        <div>
          <h2>Another round coming up?</h2>
          <p>Go through the questions they are likely to ask, with your own answers.</p>
        </div>
        <ButtonLink href="/prep">Prepare for an interview</ButtonLink>
      </section>
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Stack>
  );
}
