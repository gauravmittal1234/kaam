import type { Metadata } from 'next';
import { ResumeTabs } from '@/components/ResumeTabs';
import { ButtonLink, Card, EmptyState, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getConfirmedProfile,
  getOnboardingState,
  getPreferences,
  getVoiceIntro,
  profileToForm,
} from '@/modules/profile';
import { ProfileView } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Profile' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences, voiceIntro, onboarding] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
    getVoiceIntro(user.id),
    getOnboardingState(user.id),
  ]);
  if (!profile) {
    return (
      <Frame kind="single">
        <PageHeader title="Profile" />
        <Card>
          <EmptyState
            art="resume"
            title="Your profile isn't set up yet"
            icon="user"
            tall
            action={
              <ButtonLink href="/onboarding" variant="primary">
                {onboarding.stage === 'start' ? 'Set up your profile' : 'Continue setting up'}
              </ButtonLink>
            }
          >
            Add your resume and check what we read from it. It takes a few minutes.
          </EmptyState>
        </Card>
      </Frame>
    );
  }
  return (
    <Stack>
      <PageHeader title="Resume" />
      <ResumeTabs current="profile" />
      <ProfileView
        profile={profile}
        preferences={preferences}
        voiceIntro={voiceIntro}
        hasPendingResume={onboarding.stage !== 'start'}
        form={profileToForm(profile)}
        now={new Date()}
      />
    </Stack>
  );
}
