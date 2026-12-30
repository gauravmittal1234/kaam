import type { Metadata } from 'next';
import { Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  draftSources,
  draftToInput,
  getOnboardingState,
  getPreferences,
  isResumeReadingOn,
  readPendingResumeText,
} from '@/modules/profile';
import {
  CheckProfile,
  LinkedInImport,
  ReadingProgress,
  ResumeIntake,
  ResumeProblem,
  ResumeReadingOff,
  WayIn,
} from '@/modules/profile/components';
import { getSpokenState, isSpokenOn } from '@/modules/spoken';

export const metadata: Metadata = { title: 'Your resume' };
export const dynamic = 'force-dynamic';

/** Resume in, profile out: start, reading, check and confirm, or what went wrong. */
export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ way?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const [state, preferences] = await Promise.all([
    getOnboardingState(user.id),
    getPreferences(user.id),
  ]);
  // Preferences are the step after this one, until they have been saved once.
  const isSetup = !state.hasProfile && !preferences.isSaved;
  const { way } = await searchParams;
  const intake = (
    <ResumeIntake
      key={String(way)}
      startWith={way === 'paste' ? 'paste' : 'file'}
      // The one that did not work is kept until this one takes its place.
      isInstead={state.stage === 'failed' || state.stage === 'unreadable'}
      hasProfile={state.hasProfile}
      isSetup={isSetup}
      other={
        <>
          <TellInstead userId={user.id} />
          <LinkedInImport />
        </>
      }
    />
  );
  switch (state.stage) {
    case 'start':
      return isResumeReadingOn() ? (
        intake
      ) : (
        <Stack>
          <ResumeReadingOff hasProfile={state.hasProfile} />
          <LinkedInImport />
        </Stack>
      );
    case 'reading':
      return <ReadingProgress sinceMs={state.since.getTime()} isSetup={isSetup} />;
    case 'review': {
      const { resumeFileId, source } = state;
      return (
        <CheckProfile
          // A new resume gets a fresh form rather than the last one's edits.
          key={resumeFileId}
          read={{ input: draftToInput(state.draft), sources: draftSources(state.draft) }}
          progress={state.progress}
          text={await readPendingResumeText(user.id, resumeFileId)}
          file={
            source === 'pdf' || source === 'docx'
              ? {
                  href: `/api/profile/resume/${resumeFileId}`,
                  name: source === 'pdf' ? 'Download the PDF' : 'Download the Word file',
                }
              : null
          }
          resumeFileId={resumeFileId}
          isSetup={isSetup}
        />
      );
    }
    case 'unreadable':
    case 'failed':
      if ((way === 'paste' || way === 'file') && isResumeReadingOn()) return intake;
      return (
        <ResumeProblem
          kind={state.stage === 'failed' && state.isSpent ? 'spent' : state.stage}
          source={state.source === 'linkedin' ? 'text' : state.source}
        />
      );
  }
}

/** For somebody without a resume at hand: five questions, out loud. */
async function TellInstead({ userId }: { userId: number }) {
  if (!isSpokenOn()) return null;
  const { stage } = await getSpokenState(userId);
  return (
    <WayIn
      href="/onboarding/tell"
      icon="mic"
      title={stage === 'start' ? 'Tell it, do not type it' : 'Back to what you told us'}
      about={stage === 'start' ? 'Five questions, out loud' : 'Your answers are waiting'}
    />
  );
}
