import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { panelStyles as styles } from '@/components/forms';
import { Card, CardBody, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnInterviews } from '@/modules/interviews';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import { findPrepIdForInterview, isPrepOn } from '@/modules/prep';
import { InterviewPicks, StartPrepForm, WhatYouGet } from '@/modules/prep/components';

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
  const own = (await listOwnInterviews(user.id)).filter((it) => it.status !== 'cancelled');
  const interview =
    typeof wanted === 'string' ? own.find((it) => String(it.id) === wanted) : undefined;
  // One already made is opened, not made twice. It can be written again from there.
  const made = interview ? await findPrepIdForInterview(user.id, interview.id) : null;
  if (made !== null) redirect(`/prep/${made}`);
  const coming = own.filter((it) => it === interview || (!it.hasStarted && !it.isOnHold));
  // Nearest first; one with no time yet comes last.
  coming.sort((a, b) => (a.startsAt?.getTime() ?? Infinity) - (b.startsAt?.getTime() ?? Infinity));
  const [logos, allowance] = await Promise.all([
    getCompanyLogos(coming.map((it) => it.companyId)),
    getAllowance({ userId: user.id }, 'prep'),
  ]);
  // An interview that was picked is never counted.
  const isUsedUp = !interview && !allowance.isAllowed;
  return (
    <Stack>
      <PageHeader
        back={{ href: '/prep', label: 'Interview prep' }}
        title="Prepare for an interview"
      />
      <Frame kind="rail" right={<WhatYouGet />}>
        {isPrepOn() ? (
          <InterviewPicks
            interviews={coming}
            logos={logos}
            pickedId={interview?.id ?? null}
            now={new Date()}
          />
        ) : null}
        {isUsedUp && isPrepOn() ? (
          <LimitNote
            allowance={allowance}
            owner={{ userId: user.id }}
            back="/prep/new"
            also="Your own AI can still help: copy the brief below."
          />
        ) : null}
        <Card>
          <CardBody>
            {interview ? null : <PassLine allowance={allowance} back="/prep/new" />}
            {isPrepOn() ? null : (
              <p className={styles.notice} role="status">
                Interview preparation is switched off right now.
              </p>
            )}
            <StartPrepForm
              canWrite={isPrepOn() && !isUsedUp}
              key={interview?.id ?? 'other'}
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
          </CardBody>
        </Card>
      </Frame>
    </Stack>
  );
}
