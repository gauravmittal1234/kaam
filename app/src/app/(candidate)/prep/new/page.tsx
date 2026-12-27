import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { panelStyles as styles } from '@/components/forms';
import { Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnInterviews } from '@/modules/interviews';
import { findPrepIdForInterview, isPrepOn } from '@/modules/prep';
import { StartPrepForm } from '@/modules/prep/components';

export const metadata: Metadata = { title: 'Prepare for an interview' };
export const dynamic = 'force-dynamic';

export default async function NewPrepPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { interview: wanted } = await searchParams;
  // Only one of the caller's own interviews can be picked; any other id is ignored.
  const interview =
    typeof wanted === 'string'
      ? (await listOwnInterviews(user.id)).find(
          (own) => String(own.id) === wanted && own.status !== 'cancelled',
        )
      : undefined;
  // One already made is opened, not made twice. It can be written again from there.
  const made = interview ? await findPrepIdForInterview(user.id, interview.id) : null;
  if (made !== null) redirect(`/prep/${made}`);
  return (
    <div className={styles.stack}>
      <Link href="/prep" className={styles.back}>
        ← Interview prep
      </Link>
      <Card>
        <CardHeader
          level={1}
          title="Prepare for an interview"
          subtitle={
            interview
              ? `${interview.roleTitle} at ${interview.companyName}`
              : 'Any interview counts, whether or not you found it on Rolish.'
          }
        />
        <div className={styles.section}>
          {isPrepOn() ? (
            <StartPrepForm
              interview={
                interview
                  ? {
                      id: interview.id,
                      hasRole: interview.pitchId !== null,
                      about: [
                        interview.note,
                        interview.attendees ? `With: ${interview.attendees}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n')
                        .slice(0, 1000),
                    }
                  : null
              }
            />
          ) : (
            <p className={styles.notice} role="status">
              Interview preparation is switched off right now.
            </p>
          )}
        </div>
      </Card>
    </div>
  );
}
