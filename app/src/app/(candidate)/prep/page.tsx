import type { Metadata } from 'next';
import { panelStyles as styles } from '@/components/forms';
import { ButtonLink, Card, EmptyState, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import { listPitches } from '@/modules/pitch';
import {
  findPrepIdForInterview,
  findPrepIdForRole,
  getPrep,
  isPrepOn,
  listPreps,
  type PrepListItem,
} from '@/modules/prep';
import { ComingList, PitchedJobs } from '@/modules/prep/components';

export const metadata: Metadata = { title: 'Interview prep' };
export const dynamic = 'force-dynamic';

const PITCHED_SHOWN = 4;

export default async function PrepListPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [preps, interviews] = await Promise.all([listPreps(user.id), listOwnInterviews(user.id)]);
  const isOn = isPrepOn();
  const coming = isOn ? await stillToPrepare(user.id, interviews) : [];
  // An interview is the nearer thing to prepare for, so jobs only stand in where none is coming.
  const pitched = isOn && coming.length === 0 ? await notPrepared(user.id) : [];
  const [logos, needsJob] = await Promise.all([
    getCompanyLogos([...preps, ...coming, ...pitched].map((item) => item.companyId)),
    withoutJob(user.id, preps),
  ]);
  const items = [
    ...coming.map((interview) => ({ kind: 'interview' as const, interview })),
    ...preps.map((prep) => ({ kind: 'prep' as const, prep })),
  ];
  return (
    <Stack>
      <PageHeader
        title="Interview prep"
        subtitle="Walk in knowing the company, the questions and your own answers."
        actions={
          isOn && items.length > 0 ? (
            <ButtonLink href="/prep/new">
              <Icon name="plus" size="sm" />
              Another interview
            </ButtonLink>
          ) : undefined
        }
      />
      {isOn ? null : (
        <p className={styles.notice} role="status">
          Interview preparation is switched off right now.
        </p>
      )}
      {items.length > 0 ? (
        <ComingList items={items} logos={logos} now={new Date()} needsJob={needsJob} />
      ) : (
        <Card>
          <EmptyState
            art="interview"
            title="Nothing prepared yet"
            icon="idea"
            action={
              isOn ? (
                <ButtonLink href="/prep/new" variant="primary">
                  Prepare for an interview
                </ButtonLink>
              ) : undefined
            }
          >
            Start from an interview, a job that fits you, or any company you are meeting. It takes
            about three minutes to write.
          </EmptyState>
        </Card>
      )}
      {pitched.length > 0 ? <PitchedJobs pitches={pitched} logos={logos} /> : null}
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
