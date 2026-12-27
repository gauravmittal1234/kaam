import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Avatar } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getPublicPage, recordPageView } from '@/modules/outreach';
import { isHeadingLine, paragraphsOf } from '@/modules/pitch/text';
import styles from './page.module.css';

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
    <main className={styles.page}>
      <article className={styles.paper}>
        <header className={styles.head}>
          <h1>{page.caseStudyTitle ?? `For the ${page.roleTitle} role`}</h1>
          <div className={styles.by}>
            <Avatar name={page.candidateName} size="lg" />
            <p>
              <strong>{page.candidateName}</strong>
              Case study for the {page.roleTitle} role at {page.companyName}
            </p>
          </div>
          {page.hasVoiceIntro ? (
            <div className={styles.voice}>
              <p id="voice-label">A short voice introduction</p>
              <audio
                controls
                preload="none"
                src={`/p/${token}/voice`}
                aria-labelledby="voice-label"
                data-testid="public-voice"
              />
            </div>
          ) : null}
        </header>
        {/* Rendered as text, paragraph by paragraph. Never as markup. */}
        <div className={styles.body} data-testid="public-case-study">
          {paragraphsOf(page.caseStudyBody).map((paragraph, index) =>
            isHeadingLine(paragraph) ? (
              <h2 key={index}>{paragraph}</h2>
            ) : (
              <p key={index}>{paragraph}</p>
            ),
          )}
        </div>
      </article>
      <p className={styles.foot}>
        Shared privately through {getConfig().appName} by {page.candidateName}. This page is not
        listed in search engines, and its author can take it down at any time.
      </p>
    </main>
  );
}
