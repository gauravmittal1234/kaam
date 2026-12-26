import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getPublicPage, recordPageView } from '@/modules/outreach';
import { outreachStyles as styles } from '@/modules/outreach/components';

export const dynamic = 'force-dynamic';

/** Never listed, never archived, and its address is never handed to another site. */
export const metadata: Metadata = {
  title: 'Case study',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
  referrer: 'no-referrer',
};

/**
 * A pitch's public page: the case study as it was approved and, if it was approved with
 * the pitch, the voice intro. No pay, no phone number, no recipients, no contact details.
 * A page that is off, unpublished or unknown is simply not found.
 */
export default async function PublicPitchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getPublicPage(token);
  if (!page) notFound();

  // Count the visit: a time and nothing else. The browser's name is looked at only to
  // leave out link previews, and the signed-in owner is never counted.
  const viewer = await getCurrentUser();
  await recordPageView(token, {
    userAgent: (await headers()).get('user-agent'),
    viewerUserId: viewer?.id ?? null,
  });

  return (
    <main className={styles.public}>
      <header className={styles.publicHead}>
        <p className={styles.small}>Case study</p>
        <h1>{page.caseStudyTitle ?? `For the ${page.roleTitle} role`}</h1>
        <p className={styles.publicBy}>
          By {page.candidateName}, for the {page.roleTitle} role at {page.companyName}
        </p>
      </header>
      <Card>
        {/* Rendered as text, with its line breaks. Never as markup. */}
        <div className={styles.publicBody} data-testid="public-case-study">
          {page.caseStudyBody}
        </div>
        {page.hasVoiceIntro ? (
          <div className={styles.publicAudio}>
            <p className={styles.small}>A short voice introduction from {page.candidateName}</p>
            <audio controls preload="none" src={`/p/${token}/voice`} data-testid="public-voice" />
          </div>
        ) : null}
      </Card>
      <p className={styles.publicFoot}>
        Shared privately through {getConfig().appName} by {page.candidateName}. This page is not
        listed in search engines, and its author can take it down at any time.
      </p>
    </main>
  );
}
