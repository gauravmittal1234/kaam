import type { Metadata } from 'next';
import { panelStyles as styles } from '@/components/forms';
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
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews } from '@/modules/interviews';
import { listPitches } from '@/modules/pitch';
import { findPrepIdForRole, isPrepOn, listPreps } from '@/modules/prep';
import { PitchedJobs, PrepList, UpcomingInterviews, WhatYouGet } from '@/modules/prep/components';

export const metadata: Metadata = { title: 'Interview prep' };
export const dynamic = 'force-dynamic';

const PITCHED_SHOWN = 4;

export default async function PrepListPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [preps, interviews] = await Promise.all([listPreps(user.id), listOwnInterviews(user.id)]);
  const isOn = isPrepOn();
  const coming = interviews.filter(
    (interview) => interview.status !== 'cancelled' && !interview.hasStarted && !interview.isOnHold,
  );
  // An interview is the nearer thing to prepare for, so jobs only stand in where none is coming.
  const pitched = isOn && coming.length === 0 ? await notPrepared(user.id) : [];
  const logos = await getCompanyLogos(
    [...preps, ...coming, ...pitched].map((item) => item.companyId),
  );
  return (
    <Stack>
      <PageHeader
        title="Interview prep"
        subtitle="Walk in knowing the company, the questions and your own answers."
        actions={
          isOn && preps.length > 0 ? (
            <ButtonLink href="/prep/new" variant="primary">
              Prepare for an interview
            </ButtonLink>
          ) : undefined
        }
      />
      <Frame kind="rail" right={<WhatYouGet />}>
        {isOn ? null : (
          <p className={styles.notice} role="status">
            Interview preparation is switched off right now.
          </p>
        )}
        {isOn && coming.length > 0 ? (
          <UpcomingInterviews interviews={coming} logos={logos} />
        ) : null}
        <Card data-testid="prep-list">
          {preps.length > 0 ? (
            <>
              <CardHeader title="Your preparation" />
              <PrepList preps={preps} logos={logos} />
            </>
          ) : (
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
          )}
        </Card>
        {pitched.length > 0 ? <PitchedJobs pitches={pitched} logos={logos} /> : null}
      </Frame>
    </Stack>
  );
}

async function notPrepared(userId: number) {
  const live = (await listPitches(userId))
    .filter((pitch) => pitch.status === 'needs_review' || pitch.status === 'approved')
    .slice(0, PITCHED_SHOWN);
  const preps = await Promise.all(live.map((pitch) => findPrepIdForRole(userId, pitch.roleId)));
  return live.filter((_, index) => preps[index] === null);
}
