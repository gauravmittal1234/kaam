import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { getConfig } from '@/lib/config';
import { isPreviewOn, isPreviewResumeOn } from '@/modules/preview';
import { INDIA_CITIES } from '@/modules/roles';
import { PreviewForm } from './PreviewForm';
import { SignUpStep } from './SignUpStep';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const { invitedEmails } = getConfig();
  const isListed = isPreviewOn() && invitedEmails === null;
  return {
    title: 'See open jobs that fit you',
    description: 'Answer four short questions and see real open jobs in India. No account needed.',
    ...(isListed ? {} : { robots: { index: false, follow: false } }),
  };
}

/** Open to anyone, so it is a page that does not exist until PREVIEW_ENABLED=1. */
export default function PreviewPage() {
  if (!isPreviewOn()) notFound();
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/preview" hasSignIn />
      <Shell>
        <PreviewForm
          cities={[...INDIA_CITIES].sort()}
          next={<SignUpStep />}
          nextAfterIdea={isPreviewResumeOn() ? <SignUpStep hasIdea /> : null}
        />
      </Shell>
    </>
  );
}
