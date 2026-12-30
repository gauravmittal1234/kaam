import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { fitUrl, getPublicFit, recordFitView } from '@/modules/fit';
import { FitPageView } from '@/modules/fit/components';
import { mayAsk } from './limit';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

/** Never listed, never archived, and its address is never handed to another site. */
export const metadata: Metadata = {
  title: 'For your role',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
  referrer: 'no-referrer',
};

/**
 * What a job asks for beside one person's work, for the people who are hiring. Only the copy made
 * when it was published is read. One that is down, or never was, is simply not found.
 */
export default async function FitPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, asked] = await Promise.all([params, headers()]);
  if (!mayAsk(asked)) {
    return (
      <main id="main" className={styles.wait}>
        <h1>Too many visits in a minute</h1>
        <p>Wait a minute and open the link again.</p>
      </main>
    );
  }
  const found = await getPublicFit(token);
  if (!found) notFound();
  const viewer = await getCurrentUser();
  await recordFitView(token, {
    userAgent: asked.get('user-agent'),
    viewerUserId: viewer?.id ?? null,
  });
  const { appName, grievanceOfficer } = getConfig();
  const { page, hasFile, casePath, logos } = found;
  return (
    <main id="main" className={styles.sheet}>
      <FitPageView
        page={page}
        casePath={casePath}
        logos={logos}
        filePath={hasFile ? `/for/${token}/resume.pdf` : null}
      />
      <footer className={styles.foot}>
        <p>
          Made by {page.name} with {appName} for this job, from their own work history. It is not
          listed in search engines.
        </p>
        {grievanceOfficer?.email ? (
          <a
            href={`mailto:${grievanceOfficer.email}?subject=${encodeURIComponent('Report a page')}&body=${encodeURIComponent(fitUrl(token))}`}
          >
            Report this page
          </a>
        ) : null}
      </footer>
    </main>
  );
}
