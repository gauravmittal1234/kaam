import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getMatchReadiness } from '@/modules/matching';
import { AddJob, HowItGoes } from '@/modules/reach/components';

export const metadata: Metadata = { title: 'Add a job' };
export const dynamic = 'force-dynamic';

export default async function AddJobPage() {
  const user = await requirePageUser('candidate');
  const { status } = await getMatchReadiness(user.id);
  return (
    <Stack>
      <PageHeader
        title="Add a job"
        subtitle="Found one somewhere else? Bring it here to see how it fits and to pitch for it."
        back={{ href: '/matches', label: 'All jobs' }}
      />
      {status === 'no_profile' ? (
        <Card>
          <EmptyState
            art="resume"
            title="Your profile isn't confirmed yet"
            tall
            action={
              <ButtonLink href="/onboarding" variant="primary">
                Set up your profile
              </ButtonLink>
            }
          >
            A job is held against a profile you have checked. Add your resume first.
          </EmptyState>
        </Card>
      ) : status === 'no_preferences' ? (
        <Card>
          <EmptyState
            art="welcome"
            title="Say what you are looking for"
            tall
            action={
              <ButtonLink href="/preferences" variant="primary">
                Set your preferences
              </ButtonLink>
            }
          >
            A job is held against the roles, places and pay you want. Add them first.
          </EmptyState>
        </Card>
      ) : (
        <Frame
          kind="rail"
          right={
            <HowItGoes
              title="What happens"
              steps={[
                'We read the post and show you what we found.',
                'You correct it and add it. Only you see it.',
                'You see how it fits you, and can start a pitch.',
              ]}
            />
          }
        >
          <AddJob />
        </Frame>
      )}
    </Stack>
  );
}
