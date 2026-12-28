import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isPitchDraftingOn } from '@/modules/pitch';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { HowItGoes, WriteToCompany } from '@/modules/reach/components';

export const metadata: Metadata = { title: 'Write to a company' };
export const dynamic = 'force-dynamic';

export default async function WriteToCompanyPage() {
  const user = await requirePageUser('candidate');
  const [profile, wants] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
  ]);
  return (
    <Stack>
      <PageHeader
        title="Write to a company"
        subtitle="Like a company that has no job posted for you? Write to it with an idea."
        back={{ href: '/matches', label: 'All jobs' }}
      />
      {!profile ? (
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
            A pitch is written only from what you confirmed. Add your resume first.
          </EmptyState>
        </Card>
      ) : !isPitchDraftingOn() ? (
        <Card>
          <EmptyState art="draft" title="Drafting is switched off right now" tall>
            Nothing is wrong on your side. Try again later.
          </EmptyState>
        </Card>
      ) : (
        <Frame
          kind="rail"
          right={
            <HowItGoes
              title="What happens"
              steps={[
                'We read the company’s own website.',
                'The pitch says what you noticed, what you would do first and what you have done before.',
                'It says plainly that you are not answering a job post.',
                'You read it, choose who gets it and press Send yourself.',
              ]}
            />
          }
        >
          <WriteToCompany wanted={wants.roleTitles.slice(0, 1)} />
        </Frame>
      )}
    </Stack>
  );
}
