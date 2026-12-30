import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Icon, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getOnboardingState } from '@/modules/profile';
import {
  getResumeSettings,
  getResumeSource,
  getWebPage,
  hasResumePhoto,
  pageAddressUrl,
} from '@/modules/resumes';
import { ResumeStudio } from '@/modules/resumes/components';
import { isSpokenOn } from '@/modules/spoken';
import { SetUpLink } from '../SetUpLink';
import { getAimedJob } from './review/aim-jobs';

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
        <Card data-edge>
          <EmptyState
            art="resume"
            title="Your resume starts here"
            tall
            action={
              <>
                <SetUpLink userId={user.id} />
                {isSpokenOn() && stage === 'start' ? (
                  <ButtonLink href="/onboarding/tell">
                    <Icon name="mic" size="sm" />
                    Tell it instead
                  </ButtonLink>
                ) : null}
              </>
            }
          >
            <span className={phone.wide}>
              A PDF or Word file, pasted text or your LinkedIn export. Once you have checked it, you
              can choose from 30 types of resume, download it and put it on the web.
            </span>
            <span className={phone.phone}>PDF, Word or pasted text.</span>
          </EmptyState>
        </Card>
      </Stack>
    );
  }
  const [settings, web, hasPhoto] = await Promise.all([
    getResumeSettings(user.id),
    getWebPage(user.id),
    hasResumePhoto(user.id),
  ]);
  return (
    <ResumeStudio
      source={source}
      initial={settings}
      ownEmail={user.email}
      today={new Date().getTime()}
      aim={await getAimedJob(user.id, source.skills, settings)}
      hasPhoto={hasPhoto}
      web={{
        isLive: web.isLive,
        hasChanged: web.hasChanged,
        isBlocked: web.blocked !== null,
        shown: web.address ? pageAddressUrl(web.address).replace(/^https?:\/\//, '') : null,
      }}
    />
  );
}
