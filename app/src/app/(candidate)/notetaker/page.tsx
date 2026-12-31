import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeNearDay } from '@/lib/india-time';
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
import { isNotetakerOn, listNotes, recorderStoreUrl } from '@/modules/notetaker';
import {
  AutoRefresh,
  HowItWorks,
  isWaiting,
  NotesList,
  notetakerStyles as styles,
  SampleNote,
  SearchNotes,
  wordsStyles as words,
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
  const [items, written, coming] = await Promise.all([
    listNotes(user.id),
    listDebriefs(user.id),
    comingInterviews(user.id),
  ]);
  const [nearest] = coming;
  const logos = await getCompanyLogos(
    nearest ? [(nearest.kind === 'prep' ? nearest.prep : nearest.interview).companyId] : [],
  );
  const next =
    nearest === undefined ? null : (
      <>
        <div className={styles.comingHead}>
          <h2>Your next interview</h2>
          <span>
            {isNotetakerOn() && nearest.kind === 'interview' ? (
              <Link href={`/notetaker/record?interview=${nearest.interview.id}`}>Record it</Link>
            ) : null}
            {coming.length > 1 ? <Link href="/prep">See all {coming.length}</Link> : null}
          </span>
        </div>
        <ComingList items={[nearest]} logos={logos} now={new Date()} needsJob={new Set()} />
      </>
    );
  const isOn = isNotetakerOn();
  return (
    <Stack>
      <PageHeader
        title="Interview notes"
        subtitle={items.length > 0 ? 'Only you can see them.' : undefined}
        actions={
          <span data-tucked className={words.how}>
            <HowItWorks />
          </span>
        }
      />
      {isOn ? <Ways hasExtension={recorderStoreUrl() !== null} /> : null}
      {next}
      {items.length > 0 ? (
        <SearchNotes>
          <Card>
            <NotesList items={items} label="Your recordings" />
          </Card>
        </SearchNotes>
      ) : isOn && written.length === 0 ? (
        <SampleNote />
      ) : null}
      <OwnNotes userId={user.id} isOpen />
      {items.some(isWaiting) ? <AutoRefresh /> : null}
    </Stack>
  );
}

/** The four ways to get notes of an interview. */
function Ways({ hasExtension }: { hasExtension: boolean }) {
  return (
    <div>
      <nav className={words.ways} aria-label="Make notes of an interview">
        <Link href="/notetaker/record">
          <Icon name="mic" />
          <b>Record an interview</b>
          <span className={words.wide}>
            A video call, a phone call or in person. Nothing to install.
          </span>
        </Link>
        <Link href="/notetaker/record?how=memo">
          <Icon name="chat" />
          <b>Say what you remember</b>
          <span className={words.wide}>Speak for a few minutes afterwards</span>
        </Link>
        <Link href="/notetaker/upload">
          <Icon name="upload" />
          <b>Send a recording</b>
          <span className={words.wide}>One you made yourself</span>
        </Link>
        <Link href="/notetaker/write">
          <Icon name="edit" />
          <b>Write it down</b>
          <span className={words.wide}>With a thank-you mail</span>
        </Link>
      </nav>
      {hasExtension ? (
        <p className={styles.small}>
          Many calls in Chrome? <Link href="/notetaker/connect">Add the Rolish recorder</Link> and
          start it from the call itself.
        </p>
      ) : null}
    </div>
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
              : writeNearDay(day),
      };
    });
  const hasOpen = notes.some((note) => note.promises.some((each) => !each.isDone));
  return (
    <>
      {isOpen && fresh.length === 0 ? null : (
        <WriteNow fresh={fresh} isFirst={notes.length === 0} />
      )}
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
      ) : isOpen ? null : (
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
