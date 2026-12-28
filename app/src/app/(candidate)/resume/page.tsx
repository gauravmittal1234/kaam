import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getOnboardingState } from '@/modules/profile';
import { getResumeSettings, getResumeSource, getWebPage, pageAddressUrl } from '@/modules/resumes';
import { ResumeStudio } from '@/modules/resumes/components';
import { isSpokenOn } from '@/modules/spoken';

export const metadata: Metadata = { title: 'Resume' };
export const dynamic = 'force-dynamic';

export default async function ResumePage() {
  const user = await requirePageUser('candidate');
  const source = await getResumeSource(user.id);
  if (!source) {
    const { stage } = await getOnboardingState(user.id);
    return (
      <Stack>
        <PageHeader title="Resume" />
        <Card>
          <EmptyState
            art="resume"
            title="Bring your resume in first"
            tall
            action={
              <>
                <ButtonLink href="/onboarding" variant="primary">
                  {stage === 'start' ? 'Bring it in' : 'Continue setting up'}
                </ButtonLink>
                {isSpokenOn() && stage === 'start' ? (
                  <ButtonLink href="/onboarding/tell">
                    <Icon name="mic" size="sm" />
                    Tell it instead
                  </ButtonLink>
                ) : null}
              </>
            }
          >
            A PDF, pasted text or your LinkedIn export. Once you have checked it, you can pick from
            14 templates, download it and put it on the web.
          </EmptyState>
        </Card>
      </Stack>
    );
  }
  const [settings, web] = await Promise.all([getResumeSettings(user.id), getWebPage(user.id)]);
  return (
    <ResumeStudio
      source={source}
      initial={settings}
      ownEmail={user.email}
      today={new Date().getTime()}
      web={{
        isLive: web.isLive,
        hasChanged: web.hasChanged,
        isBlocked: web.blocked !== null,
        shown: web.address ? pageAddressUrl(web.address).replace(/^https?:\/\//, '') : null,
      }}
    />
  );
}
