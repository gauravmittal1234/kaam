import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Card, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeDay } from '@/lib/india-time';
import { getCompanyLogos } from '@/modules/companies';
import { listDebriefs } from '@/modules/debrief';
import {
  DebriefList,
  debriefStyles as own,
  OpenPromises,
  SampleDebrief,
  WriteNow,
} from '@/modules/debrief/components';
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

const DAY_MS = 24 * 60 * 60 * 1000;
/** After this long, nobody remembers what was asked. */
const FRESH_MS = 14 * DAY_MS;

export default async function NotetakerPage() {
  const user = await requirePageUser('candidate');
  const { interviewNotes } = await getOpenings(user.id);
  if (!interviewNotes) {
    return (
      <Stack>
        <PageHeader
          title="Interview notes"
          subtitle="What they asked, how it went and what was promised."
        />
        <OwnNotes userId={user.id} isOpen={false} />
      </Stack>
    );
  }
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
        <OwnNotes userId={user.id} isOpen />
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
      <OwnNotes userId={user.id} isOpen />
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

/** Their own notes: what to write now, what is still promised, and every note so far. */
async function OwnNotes({ userId, isOpen }: { userId: number; isOpen: boolean }) {
  const now = new Date();
  const today = indiaDate(now);
  const [notes, interviews] = await Promise.all([listDebriefs(userId), listOwnInterviews(userId)]);
  const written = new Set(notes.map((note) => note.interviewId));
  const fresh = interviews
    .filter((each) => each.status === 'booked' && each.hasStarted && !written.has(each.id))
    .filter((each) => each.startsAt && now.getTime() - each.startsAt.getTime() < FRESH_MS)
    .sort((a, b) => (b.startsAt as Date).getTime() - (a.startsAt as Date).getTime())
    .map((each) => {
      const day = indiaDate(each.startsAt as Date);
      return {
        id: each.id,
        companyName: each.companyName,
        roleTitle: each.roleTitle,
        when:
          day === today
            ? 'today'
            : day === indiaDate(new Date(now.getTime() - DAY_MS))
              ? 'yesterday'
              : writeDay(day),
      };
    });
  const hasOpen = notes.some((note) => note.promises.some((each) => !each.isDone));
  return (
    <>
      <WriteNow fresh={fresh} isFirst={notes.length === 0} />
      {notes.length > 0 ? (
        <div className={own.two} data-single={!hasOpen || undefined}>
          <section className={own.sheet}>
            <header>
              <h2>Your notes</h2>
              <span>Only you see them</span>
            </header>
            <DebriefList notes={notes} />
          </section>
          <OpenPromises notes={notes} today={today} />
        </div>
      ) : (
        <SampleDebrief />
      )}
      {isOpen ? null : (
        <p data-testid="notes-closed" className={styles.small}>
          Recording a call and getting it back as notes is not open yet.
        </p>
      )}
    </>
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
