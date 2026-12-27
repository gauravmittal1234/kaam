import type { Metadata } from 'next';
import { Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  draftSources,
  draftToInput,
  getOnboardingState,
  getPreferences,
  isResumeReadingOn,
} from '@/modules/profile';
import {
  LinkedInImport,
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
  const [state, preferences] = await Promise.all([
    getOnboardingState(user.id),
    getPreferences(user.id),
  ]);
  // Preferences are the step after this one, until they have been saved once.
  const isSetup = !state.hasProfile && !preferences.isSaved;
  switch (state.stage) {
    case 'start':
      return (
        <Stack>
          {isResumeReadingOn() ? (
            <ResumeIntake hasProfile={state.hasProfile} isSetup={isSetup} />
          ) : (
            <ResumeReadingOff hasProfile={state.hasProfile} />
          )}
          <LinkedInImport />
        </Stack>
      );
    case 'reading':
      return <ReadingProgress sinceMs={state.since.getTime()} isSetup={isSetup} />;
    case 'review':
      return (
        <ProfileForm
          // A new resume gets a fresh form rather than the last one's edits.
          key={state.resumeFileId}
          mode="confirm"
          initial={draftToInput(state.draft)}
          sources={draftSources(state.draft)}
          resumeFileId={state.resumeFileId}
          isSetup={isSetup}
        />
      );
    case 'unreadable':
    case 'failed':
      return <ResumeProblem kind={state.stage} source={state.source === 'pdf' ? 'pdf' : 'text'} />;
  }
}
