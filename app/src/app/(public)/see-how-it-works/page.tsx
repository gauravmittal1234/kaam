import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { PageHeader, Segmented, Stack } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { TryPublic } from '@/modules/guide/components';

const TITLE = 'See how it works';

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    description:
      'Try Rolish with an example job, or as a hiring team with an example role. No account needed.',
    ...(getConfig().invitedEmails === null ? {} : { robots: { index: false, follow: false } }),
  };
}

/** The working samples of "How Rolish works", for somebody who has no account. Nothing is stored. */
export default async function SeeHowItWorksPage({ searchParams }: PageProps<'/see-how-it-works'>) {
  const side = (await searchParams).as === 'hiring' ? 'hiring' : 'candidate';
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/sign-in" hasSignIn />
      <Shell>
        <Stack>
          <PageHeader
            title={TITLE}
            subtitle={
              side === 'candidate'
                ? 'Try it with an example job. No account needed.'
                : 'Try it with an example role. No account needed.'
            }
            actions={
              <Segmented
                label="Which side"
                options={[
                  { value: 'candidate', label: 'Finding a job', href: '/see-how-it-works' },
                  { value: 'hiring', label: 'Hiring', href: '/see-how-it-works?as=hiring' },
                ]}
                current={side}
              />
            }
          />
          <TryPublic key={side} side={side} />
        </Stack>
      </Shell>
    </>
  );
}
