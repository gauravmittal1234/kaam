import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { panelStyles as styles } from '@/components/forms';
import { Card, CardBody, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnInterviews } from '@/modules/interviews';
import { findPrepIdForInterview, isPrepOn } from '@/modules/prep';
import { StartPrepForm, WhatYouGet } from '@/modules/prep/components';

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
    <Stack>
      <PageHeader
        back={{ href: '/prep', label: 'Interview prep' }}
        title="Prepare for an interview"
        subtitle={
          interview
            ? `${interview.roleTitle} at ${interview.companyName}`
            : 'Any interview counts, whether or not you found it on Rolish.'
        }
      />
      <Frame kind="rail" right={<WhatYouGet />}>
        <Card>
          <CardBody>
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
          </CardBody>
        </Card>
      </Frame>
    </Stack>
  );
}
