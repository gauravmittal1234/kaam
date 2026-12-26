import type { Metadata } from 'next';
import { ButtonLink, Card, CardBody, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

export default async function CandidateHomePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences, onboarding] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
    getOnboardingState(user.id),
  ]);

  if (!profile) {
    return (
      <Card>
        <CardHeader level={1} title="Home" />
        <EmptyState
          title="Your profile isn't set up yet"
          tall
          action={
            <ButtonLink href="/onboarding" variant="primary">
              {onboarding.stage === 'start' ? 'Set up your profile' : 'Continue setting up'}
            </ButtonLink>
          }
        >
          Start with your resume. We read it into a profile, and you check every line before
          anything is used.
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader level={1} title={`Welcome, ${profile.fullName.split(' ')[0]}`} />
      {preferences.isSaved ? (
        <EmptyState title="Your profile is ready" tall>
          Roles that fit what you want will show up here once matching is part of this build. Until
          then you can keep your <a href="/profile">profile</a> and{' '}
          <a href="/preferences">preferences</a> up to date.
        </EmptyState>
      ) : (
        <CardBody>
          <EmptyState
            title="One step left: say what you want"
            tall
            action={
              <ButtonLink href="/preferences" variant="primary">
                Set your preferences
              </ButtonLink>
            }
          >
            Your profile is confirmed. Add the roles, places and pay you would consider.
          </EmptyState>
        </CardBody>
      )}
    </Card>
  );
}
