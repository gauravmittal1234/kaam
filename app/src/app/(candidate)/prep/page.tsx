import type { Metadata } from 'next';
import Link from 'next/link';
import { panelStyles as styles } from '@/components/forms';
import { ButtonLink, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { ROLE_TYPE_LABEL } from '@/modules/funnel/rates';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import { listAskedQuestions } from '@/modules/notetaker';
import { AskedBefore } from '@/modules/notetaker/components';
import { listPitches } from '@/modules/pitch';
import {
  findPrepIdForInterview,
  findPrepIdForRole,
  getPrep,
  isPrepOn,
  listPreps,
  type PrepListItem,
} from '@/modules/prep';
import { ComingList, inOrder, NextUp, PitchedJobs } from '@/modules/prep/components';
import { canHearAnswers, getBank, listPractice } from '@/modules/practice';
import { Bank, History, PractiseFirst } from '@/modules/practice/components';
import phone from '@/components/ui/phone.module.css';
import place from './prep-page.module.css';

export const metadata: Metadata = { title: 'Interview prep' };
export const dynamic = 'force-dynamic';

const PITCHED_SHOWN = 4;

export default async function PrepListPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [preps, interviews, sessions, bank, asked] = await Promise.all([
    listPreps(user.id),
    listOwnInterviews(user.id),
    listPractice(user.id),
    getBank(user.id),
    listAskedQuestions(user.id),
  ]);
  const isOn = isPrepOn();
  const coming = isOn ? await stillToPrepare(user.id, interviews) : [];
  // An interview is the nearer thing to prepare for, so jobs only stand in where none is coming.
  const pitched = isOn && coming.length === 0 ? await notPrepared(user.id) : [];
  const [logos, needsJob] = await Promise.all([
    getCompanyLogos([...preps, ...coming, ...pitched].map((item) => item.companyId)),
    withoutJob(user.id, preps),
  ]);
  const now = new Date();
  const items = inOrder(
    [
      ...coming.map((interview) => ({ kind: 'interview' as const, interview })),
      ...preps.map((prep) => ({ kind: 'prep' as const, prep })),
    ],
    now,
  );
  // What has a time ahead leads the page; else an interview whose time is not fixed yet.
  const next = items.find((item) => {
    const it = item.kind === 'prep' ? item.prep : item.interview;
    return it.startsAt ? it.startsAt >= now : item.kind === 'interview';
  });
  const others = items.filter((item) => item !== next);
  const nextPrepId = next?.kind === 'prep' ? next.prep.id : null;
  return (
    <Stack>
      <PageHeader
        title="Interview prep"
        subtitle="Walk in knowing the company, the questions and your own answers."
        actions={
          isOn && items.length > 0 ? (
            <span data-tucked className={phone.icon}>
              <ButtonLink href="/prep/new" aria-label="Another interview">
                <Icon name="plus" size="sm" />
                <span className={phone.wide}>Another interview</span>
              </ButtonLink>
            </span>
          ) : undefined
        }
      />
      {isOn ? null : (
        <p className={styles.notice} role="status">
          Interview preparation is switched off right now.
        </p>
      )}
      {next ? (
        <NextUp
          item={next}
          logos={logos}
          now={now}
          practised={
            sessions.filter(
              (session) =>
                nextPrepId !== null && session.prepId === nextPrepId && session.status !== 'open',
            ).length
          }
        />
      ) : (
        <PractiseFirst canPrepare={isOn} />
      )}
      <div className={place.two}>
        <div className={place.main}>
          {others.length > 0 ? (
            <section>
              <h2>{next ? 'Also prepared' : 'Your preparations'}</h2>
              <ComingList items={others} logos={logos} now={now} needsJob={needsJob} />
            </section>
          ) : null}
          {pitched.length > 0 ? <PitchedJobs pitches={pitched} logos={logos} /> : null}
          <AskedBefore questions={asked} title="What employers really asked you" />
          <Bank
            questions={bank.questions}
            asked={Object.fromEntries(bank.asked)}
            canSpeak={canHearAnswers()}
            forWork={bank.roleType ? `${ROLE_TYPE_LABEL[bank.roleType].toLowerCase()} jobs` : null}
          />
        </div>
        <aside className={place.side}>
          <History sessions={sessions} />
          {next ? (
            <ButtonLink href="/prep/practice" block>
              General practice
            </ButtonLink>
          ) : null}
          <Link href="/notetaker" className={place.after}>
            <Icon name="text" />
            <span>
              <b>After an interview</b>
              <span className={phone.wide}>
                Write down what they asked, and get your thank-you mail.
              </span>
            </span>
          </Link>
        </aside>
      </div>
    </Stack>
  );
}

/** Interviews still to come with nothing made for them. */
async function stillToPrepare(userId: number, interviews: OwnInterview[]) {
  const coming = interviews.filter(
    (interview) => interview.status !== 'cancelled' && !interview.hasStarted && !interview.isOnHold,
  );
  const preps = await Promise.all(
    coming.map((interview) => findPrepIdForInterview(userId, interview.id)),
  );
  return coming.filter((_, index) => preps[index] === null);
}

async function notPrepared(userId: number) {
  const live = (await listPitches(userId))
    .filter((pitch) => pitch.status === 'needs_review' || pitch.status === 'approved')
    .slice(0, PITCHED_SHOWN);
  const preps = await Promise.all(live.map((pitch) => findPrepIdForRole(userId, pitch.roleId)));
  return live.filter((_, index) => preps[index] === null);
}

/** The ones that did not finish and were never told what the job is. */
async function withoutJob(userId: number, preps: PrepListItem[]): Promise<Set<number>> {
  const failed = preps.filter((prep) => prep.status === 'failed');
  const whole = await Promise.all(failed.map((prep) => getPrep(userId, prep.id)));
  return new Set(
    whole.flatMap((prep) => (prep && prep.roleId === null && !prep.hasJobText ? [prep.id] : [])),
  );
}
