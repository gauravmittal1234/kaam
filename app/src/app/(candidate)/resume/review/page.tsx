import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ResumeTabs } from '@/components/ResumeTabs';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getResumeSource } from '@/modules/resumes';

export const metadata: Metadata = { title: 'Resume review' };
export const dynamic = 'force-dynamic';

export default async function ResumeReviewPage() {
  const user = await requirePageUser('candidate');
  const source = await getResumeSource(user.id);
  if (!source) redirect('/resume');
  return (
    <Stack>
      <PageHeader title="Resume" />
      <ResumeTabs current="review" />
    </Stack>
  );
}
