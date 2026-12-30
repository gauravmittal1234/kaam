import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Frame, PageHeader, Stack, Wide } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { isCheckOn } from '@/modules/check';
import { getMatchReadiness } from '@/modules/matching';
import { AddJob, HowItGoes } from '@/modules/reach/components';
import { SetUpLink } from '../../SetUpLink';

export const metadata: Metadata = { title: 'Add a job' };
export const dynamic = 'force-dynamic';

export default async function AddJobPage() {
  const user = await requirePageUser('candidate');
  const { status } = await getMatchReadiness(user.id);
  return (
    <Stack className={phone.sections}>
      <PageHeader
        title="Add a job"
        subtitle="Found one somewhere else? Bring it here to see how it fits and to pitch for it."
        back={{ href: '/matches', label: 'Jobs for you' }}
      />
      {status === 'no_profile' ? (
        <Card data-edge>
          <EmptyState
            art="resume"
            title="Your profile isn't confirmed yet"
            tall
            action={<SetUpLink userId={user.id} />}
          >
            <Wide>A job is held against a profile you have checked. Add your resume first.</Wide>
          </EmptyState>
        </Card>
      ) : status === 'no_preferences' ? (
        <Card data-edge>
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
            <Wide>A job is held against the roles, places and pay you want. Add them first.</Wide>
          </EmptyState>
        </Card>
      ) : (
        <Frame
          kind="rail"
          right={
            <div className={phone.wide}>
              <HowItGoes
                title="What happens"
                steps={[
                  'We read the post and show you what we found.',
                  'You correct it and add it. Only you see it.',
                  'You see how it fits you, and can start a pitch.',
                ]}
              />
              {isCheckOn() ? (
                <ButtonLink href="/check" variant="outline">
                  Not sure it is real? Check it first
                </ButtonLink>
              ) : null}
            </div>
          }
        >
          <AddJob />
        </Frame>
      )}
    </Stack>
  );
}
