import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getConfirmedProfile,
  getOnboardingState,
  getPreferences,
  getVoiceIntro,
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
      <Card>
        <CardHeader level={1} title="Profile" />
        <EmptyState
          title="Your profile isn't set up yet"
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
    );
  }
  return (
    <ProfileView
      profile={profile}
      preferences={preferences}
      voiceIntro={voiceIntro}
      hasPendingResume={onboarding.stage !== 'start'}
    />
  );
}
