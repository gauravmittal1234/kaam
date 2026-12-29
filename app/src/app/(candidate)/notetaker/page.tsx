import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews } from '@/modules/interviews';
import { listNotes } from '@/modules/notetaker';
import {
  AutoRefresh,
  HowItWorks,
  isWaiting,
  NotesList,
  notetakerStyles as styles,
  SampleNote,
} from '@/modules/notetaker/components';
import { getOpenings } from '@/modules/openings';
import { findPrepIdForInterview, isPrepOn, listPreps } from '@/modules/prep';
import { ComingList, type Coming } from '@/modules/prep/components';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotetakerPage() {
  const user = await requirePageUser('candidate');
  const { interviewNotes } = await getOpenings(user.id);
  if (!interviewNotes) return <NotesClosed />;
  const [items, coming] = await Promise.all([listNotes(user.id), comingInterviews(user.id)]);
  const [nearest] = coming;
  const logos = await getCompanyLogos(
    nearest ? [(nearest.kind === 'prep' ? nearest.prep : nearest.interview).companyId] : [],
  );
  const next =
    nearest === undefined ? null : (
      <>
        <div className={styles.comingHead}>
          <h2>Your next interview</h2>
          {coming.length > 1 ? <Link href="/prep">See all {coming.length}</Link> : null}
        </div>
        <ComingList items={[nearest]} logos={logos} now={new Date()} needsJob={new Set()} />
      </>
    );
  if (items.length === 0) {
    return (
      <Stack>
        <PageHeader title="Interview notes" actions={<HowItWorks />} />
        {next}
        <section className={next ? `${styles.first} ${styles.quiet}` : styles.first}>
          <div>
            <h2>No interviews recorded yet</h2>
            <p>Start the recorder in your browser during a call. The call becomes a note here.</p>
          </div>
          <ButtonLink href="/notetaker/connect" variant={next ? 'outline' : 'primary'}>
            Connect the recorder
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
      {next}
      <Card>
        <NotesList items={items} label="Your recordings" />
      </Card>
      {next ? null : (
        <section className={styles.first}>
          <div>
            <h2>Another round coming up?</h2>
            <p>Go through the questions they are likely to ask, with your own answers.</p>
          </div>
          <ButtonLink href="/prep">Prepare for an interview</ButtonLink>
        </section>
      )}
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Stack>
  );
}

/** All there is to see for somebody with a link while the recorder cannot be added. */
function NotesClosed() {
  return (
    <Stack>
      <PageHeader title="Interview notes" />
      <Card data-testid="notes-closed">
        <EmptyState
          art="interview"
          icon="mic"
          title="Interview notes are not open yet"
          tall
          action={
            <ButtonLink href="/prep" variant="primary">
              Prepare for an interview
            </ButtonLink>
          }
        >
          Later you can record a call and get it back as notes. For now, practise the questions they
          are likely to ask.
        </EmptyState>
      </Card>
    </Stack>
  );
}

/** The person's own interviews still to come, nearest first, each with what was prepared for it. */
async function comingInterviews(userId: number): Promise<Coming[]> {
  if (!isPrepOn()) return [];
  const [interviews, preps] = await Promise.all([listOwnInterviews(userId), listPreps(userId)]);
  const coming = interviews
    .filter((item) => item.status !== 'cancelled' && !item.hasStarted && !item.isOnHold)
    .sort((a, b) => (a.startsAt?.getTime() ?? Infinity) - (b.startsAt?.getTime() ?? Infinity));
  const made = await Promise.all(coming.map((item) => findPrepIdForInterview(userId, item.id)));
  return coming.map((interview, index) => {
    const prep = preps.find((item) => item.id === made[index]);
    return prep ? { kind: 'prep', prep } : { kind: 'interview', interview };
  });
}
