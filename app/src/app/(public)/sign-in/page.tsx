import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { Brand } from '@/components/shell/TopBar';
import { CompanyMark } from '@/components/ui';
import { getCurrentUser, homePathFor, sharedJobId, sharedJobPath } from '@/lib/auth';
import { getCurrentStaff } from '@/lib/auth/staff-request';
import { getConfig } from '@/lib/config';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos } from '@/modules/companies';
import { getSharedRole } from '@/modules/hiring';
import { readOpenJobs } from './open-jobs';
import { CandidateScene, HiringScene } from './Scene';
import { SharedJob } from './SharedJob';
import { SignInForm } from './SignInForm';
import styles from './SignIn.module.css';
import { TypedProvider } from './Typed';

type Props = PageProps<'/sign-in'>;

/** The job whose link was opened, looked up once for the page and what is said about it. */
const sharedRole = cache(async (id: number | null) => (id === null ? null : getSharedRole(id)));

/** What WhatsApp, LinkedIn and the tab show for the link of a job. Any other link is just sign-in. */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const job = await sharedRole(sharedJobId((await searchParams).job));
  if (!job) return { title: 'Sign in' };
  const { appName, appUrl } = getConfig();
  const title = `${job.title} at ${shownName(job.companyName)}`;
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
  const privately = `${config.appName} is private for now. Codes go only to invited email addresses.`;
  const form = (
    <SignInForm
      jobHeading={
        shared
          ? {
              title: 'Apply for this job',
              text: config.invitedEmails
                ? `${config.appName} is private for now, so for the moment codes go only to invited email addresses.`
                : 'Start with your email. We send a one-time code, and there is no password.',
            }
          : undefined
      }
      note={
        config.invitedEmails
          ? privately
          : 'New or returning, it is the same button. We email you a code, and there is no password.'
      }
      job={jobId ?? undefined}
      startAs={as === 'hiring' ? 'hiring' : 'candidate'}
      showDevMailboxLink={config.devToolsEnabled}
    />
  );
  const ask =
    config.invitedEmails && config.isInviteRequestOn ? (
      <p className={styles.ask}>
        Not invited yet? <Link href="/invite">Ask for an invite</Link>
      </p>
    ) : null;
  if (shared) {
    return (
      <div id="sign-in">
        <header className={styles.jobBrand}>
          <Brand appName={config.appName} href="/sign-in" />
        </header>
        <main id="main" tabIndex={-1}>
          <SharedJob
            job={shared}
            logo={(await getCompanyLogos([shared.companyId])).get(shared.companyId)}
          >
            {form}
            {ask}
          </SharedJob>
        </main>
      </div>
    );
  }
  const openJobs = await readOpenJobs();
  return (
    <TypedProvider>
      <div id="sign-in" className={styles.split}>
        <header className={styles.brand}>
          <Brand appName={config.appName} href="/sign-in" />
        </header>
        <main id="main" tabIndex={-1} className={styles.main}>
          {form}
          {ask}
          <p className={styles.ask}>
            New here? <Link href="/see-how-it-works">See how it works</Link>
          </p>
        </main>
        {/* Both sides are here, and SignIn.module.css shows the one that is chosen. */}
        <aside className={styles.panel} aria-label={`About ${config.appName}`}>
          <CandidateScene job={openJobs?.one ?? null} />
          <HiringScene />
          {openJobs ? (
            <div className={styles.open} data-for="candidate">
              <p>
                <b>{openJobs.jobs.toLocaleString('en-IN')} open jobs in India today</b>
                <span>
                  From {openJobs.names.join(', ')} and {openJobs.companies - openJobs.names.length}{' '}
                  more
                </span>
              </p>
              {openJobs.marks.length > 0 ? (
                <ul aria-hidden="true">
                  {openJobs.marks.map((company) => (
                    <li key={company.name}>
                      <CompanyMark name={company.name} logo={company.logo} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>
    </TypedProvider>
  );
}
