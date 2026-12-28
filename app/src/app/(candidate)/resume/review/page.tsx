import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getResumeSettings, getResumeSource } from '@/modules/resumes';
import { ResumeReview } from '@/modules/resumes/components';
import { listAimJobs } from './aim-jobs';

export const metadata: Metadata = { title: 'Resume review' };
export const dynamic = 'force-dynamic';

export default async function ResumeReviewPage() {
  const user = await requirePageUser('candidate');
  const source = await getResumeSource(user.id);
  if (!source) redirect('/resume');
  const settings = await getResumeSettings(user.id);
  const { target } = settings.review;
  const jobs = await listAimJobs(
    user.id,
    source.skills,
    target?.kind === 'job' ? target.roleId : null,
  );
  return (
    <ResumeReview
      initial={{ source, settings }}
      jobs={jobs}
      ownEmail={user.email}
      today={new Date().getTime()}
    />
  );
}
