import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { getConfig } from '@/lib/config';
import { isCheckOn } from '@/modules/check';
import { AddStep } from './AddStep';
import { CheckForm } from './CheckForm';
import { WhatToDo } from './WhatToDo';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const { invitedEmails } = getConfig();
  const isListed = isCheckOn() && invitedEmails === null;
  return {
    title: 'Is this job real?',
    description:
      'Paste a job message, a job link or a recruiter’s email address and see what we checked. Free, with no account.',
    ...(isListed ? {} : { robots: { index: false, follow: false } }),
  };
}

/** Open to anyone, so it is a page that does not exist until CHECK_ENABLED=1. */
export default function CheckPage() {
  if (!isCheckOn()) notFound();
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/check" hasSignIn />
      <Shell>
        <CheckForm whatToDo={<WhatToDo />} addStep={<AddStep />} />
      </Shell>
    </>
  );
}
