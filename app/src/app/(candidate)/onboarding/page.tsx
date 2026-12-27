import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import {
  draftSources,
  draftToInput,
  getOnboardingState,
  isResumeReadingOn,
} from '@/modules/profile';
import {
  ProfileForm,
  ReadingProgress,
  ResumeIntake,
  ResumeProblem,
  ResumeReadingOff,
} from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Set up your profile' };
export const dynamic = 'force-dynamic';

/** Resume in, profile out: start, reading, check and confirm, or what went wrong. */
export default async function OnboardingPage() {
  const user = await requirePageUser('candidate');
  const state = await getOnboardingState(user.id);
  switch (state.stage) {
    case 'start':
      return isResumeReadingOn() ? (
        <ResumeIntake hasProfile={state.hasProfile} />
      ) : (
        <ResumeReadingOff hasProfile={state.hasProfile} />
      );
    case 'reading':
      return <ReadingProgress sinceMs={state.since.getTime()} />;
    case 'review':
      return (
        <ProfileForm
          // A new resume gets a fresh form rather than the last one's edits.
          key={state.resumeFileId}
          mode="confirm"
          initial={draftToInput(state.draft)}
          sources={draftSources(state.draft)}
          resumeFileId={state.resumeFileId}
        />
      );
    case 'unreadable':
    case 'failed':
      return <ResumeProblem kind={state.stage} source={state.source === 'pdf' ? 'pdf' : 'text'} />;
  }
}
