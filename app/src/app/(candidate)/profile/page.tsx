import type { Metadata } from 'next';
import { ResumeHeader } from '@/components/ResumeHeader';
import { ButtonLink, Card, EmptyState, Frame, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getConfirmedProfile,
  getOnboardingState,
  getPreferences,
  getVoiceIntro,
  profileToForm,
} from '@/modules/profile';
import { ProfileView } from '@/modules/profile/components';
import { getSpokenState, isSpokenOn, isThin } from '@/modules/spoken';
import { TellMore } from '@/modules/spoken/components';
import { countToImprove } from '../resume/review/aim-jobs';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Profile' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences, voiceIntro, onboarding, spoken] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
    getVoiceIntro(user.id),
    getOnboardingState(user.id),
    getSpokenState(user.id),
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
              <>
                <SetUpLink userId={user.id} />
                {isSpokenOn() && onboarding.stage === 'start' ? (
                  <ButtonLink href="/onboarding/tell">
                    <Icon name="mic" size="sm" />
                    Tell it instead
                  </ButtonLink>
                ) : null}
              </>
            }
          >
            Your resume becomes a profile, and you check every line. It takes a few minutes.
          </EmptyState>
        </Card>
      </Frame>
    );
  }
  return (
    <Stack>
      <ResumeHeader
        current="profile"
        toImprove={await countToImprove(user.id)}
        subtitle="Your resume and your pitches are made from this."
      />
      {isSpokenOn() && (spoken.stage !== 'start' || isThin(profile)) ? (
        <TellMore isWaiting={spoken.stage !== 'start'} />
      ) : null}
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
