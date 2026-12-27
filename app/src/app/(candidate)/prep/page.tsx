import type { Metadata } from 'next';
import { panelStyles as styles } from '@/components/forms';
import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnInterviews } from '@/modules/interviews';
import { isPrepOn, listPreps } from '@/modules/prep';
import { PrepList, UpcomingInterviews } from '@/modules/prep/components';

export const metadata: Metadata = { title: 'Interview prep' };
export const dynamic = 'force-dynamic';

export default async function PrepListPage() {
  const user = await requirePageUser('candidate');
  // Only the caller's own are ever read.
  const [preps, interviews] = await Promise.all([listPreps(user.id), listOwnInterviews(user.id)]);
  const isOn = isPrepOn();
  const coming = interviews.filter(
    (interview) => interview.status !== 'cancelled' && !interview.hasStarted && !interview.isOnHold,
  );
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Interview prep"
          subtitle="Research on the company with its sources, the questions to expect from your CV and this job, what to ask back, and practice estimates and cases."
          actions={
            isOn ? (
              <ButtonLink href="/prep/new" variant="primary">
                Prepare for an interview
              </ButtonLink>
            ) : null
          }
        />
        {isOn ? null : (
          <div className={styles.section}>
            <p className={styles.notice} role="status">
              Interview preparation is switched off right now.
            </p>
          </div>
        )}
      </Card>
      {isOn && coming.length > 0 ? <UpcomingInterviews interviews={coming} /> : null}
      <Card data-testid="prep-list">
        <CardHeader title="Your preparation" />
        {preps.length > 0 ? (
          <PrepList preps={preps} />
        ) : (
          <EmptyState title="Nothing prepared yet">
            Start from an interview, a role in your matches, or any company you are meeting.
          </EmptyState>
        )}
      </Card>
    </div>
  );
}
