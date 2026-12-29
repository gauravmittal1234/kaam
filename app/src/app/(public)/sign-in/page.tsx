import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { Brand } from '@/components/shell/TopBar';
import { getCurrentUser, homePathFor, sharedJobId, sharedJobPath } from '@/lib/auth';
import { getCurrentStaff } from '@/lib/auth/staff-request';
import { getConfig } from '@/lib/config';
import { getSharedRole } from '@/modules/hiring';
import { HiringPanel } from './HiringPanel';
import { LivePitch } from './LivePitch';
import { SharedJob } from './SharedJob';
import { SignInForm } from './SignInForm';
import styles from './SignIn.module.css';

type Props = PageProps<'/sign-in'>;

/** The job whose link was opened, looked up once for the page and what is said about it. */
const sharedRole = cache(async (id: number | null) => (id === null ? null : getSharedRole(id)));

/** What WhatsApp, LinkedIn and the tab show for the link of a job. Any other link is just sign-in. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const job = await sharedRole(sharedJobId((await searchParams).job));
  if (!job) return { title: 'Sign in' };
  const { appName, appUrl } = getConfig();
  const title = `${job.title} at ${job.companyName}`;
  const facts = [job.place, job.work, job.pay].filter(Boolean).join(' · ');
  const description = `${facts}. See the job and apply on ${appName}.`;
  const url = `${appUrl}${sharedJobPath(job.roleId)}`;
  return {
    title,
    description,
    // A door to one job, not a page to find by searching. It closes with the job.
    robots: { index: false },
    openGraph: { type: 'website', siteName: appName, title, description, url },
    twitter: { card: 'summary', title, description },
  };
}

export default async function SignInPage({ searchParams }: Props) {
  const { as, job } = await searchParams;
  const jobId = sharedJobId(job);
  const user = await getCurrentUser();
  if (user) {
    redirect(jobId && user.kind === 'candidate' ? sharedJobPath(jobId) : homePathFor(user.kind));
  }
  if (await getCurrentStaff()) redirect('/staff');
  const config = getConfig();
  // Nothing on the page tells a job that cannot be shown from a number with none.
  const shared = await sharedRole(jobId);
  return (
    <div id="sign-in" className={styles.split}>
      <header className={styles.brand}>
        <Brand appName={config.appName} href="/sign-in" />
      </header>
      <main id="main" tabIndex={-1} className={styles.main}>
        <SignInForm
          heading={{
            title: shared ? 'Sign in to apply' : 'Sign in or join',
            text: config.invitedEmails
              ? shared
                ? `${config.appName} is private for now, so for the moment codes go only to invited email addresses.`
                : `${config.appName} is private for now. Codes go only to invited email addresses.`
              : shared
                ? 'We email you a one-time code. There is no password, and a new account takes the same code.'
                : 'We email you a one-time code. There is no password.',
          }}
          job={jobId ?? undefined}
          startAs={as === 'hiring' ? 'hiring' : 'candidate'}
          showDevMailboxLink={config.devToolsEnabled}
        />
        {config.invitedEmails && config.isInviteRequestOn ? (
          <p className={styles.ask}>
            Not invited yet? <Link href="/invite">Ask for an invite</Link>
          </p>
        ) : null}
      </main>
      {shared ? (
        <aside className={styles.panel} aria-label="The job you were sent">
          <div className={styles.side}>
            <SharedJob job={shared} />
          </div>
        </aside>
      ) : (
        <aside className={styles.panel} aria-label={`About ${config.appName}`}>
          {/* Both are here, and SignIn.module.css shows the one for the side that is chosen. */}
          <div className={styles.side} data-for="candidate">
            <div className={styles.say}>
              <p className={styles.line}>Send one pitch, written for the job.</p>
              <p className={styles.under}>
                Find open roles that fit you, and write to each with facts from your own profile.
                Nothing goes out until you approve it.
              </p>
            </div>
            <LivePitch />
          </div>
          <div className={styles.side} data-for="hiring">
            <HiringPanel />
          </div>
        </aside>
      )}
    </div>
  );
}
