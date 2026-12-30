import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { Brand } from '@/components/shell/TopBar';
import { CompanyMark, Icon } from '@/components/ui';
import { getCurrentUser, homePathFor, readCameBy, sharedJobId, sharedJobPath } from '@/lib/auth';
import { forgetInviteAction } from '@/app/actions/auth';
import { getCurrentStaff } from '@/lib/auth/staff-request';
import { isNextPlans } from '@/lib/auth/return-to';
import { getConfig } from '@/lib/config';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos } from '@/modules/companies';
import { companyOfPitchPage, readInvite } from '@/modules/growth';
import { getSharedRole } from '@/modules/hiring';
import { arePlansOn, choosePath } from '@/modules/plans';
import { readOpenJobs } from './open-jobs';
import { CandidateScene, HiringScene } from './Scene';
import { SharedJob } from './SharedJob';
import { SignInForm } from './SignInForm';
import styles from './SignIn.module.css';
import { Terms } from './Terms';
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
  const images = [
    { url: `${appUrl}/job-picture/${job.roleId}`, width: 1200, height: 630, alt: title },
  ];
  return {
    title,
    description,
    // A door to one job, not a page to find by searching. It closes with the job.
    robots: { index: false },
    // No address of its own: a site that is given one shares that, and the team member's link is lost.
    openGraph: { type: 'website', siteName: appName, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function SignInPage({ searchParams }: Props) {
  const { as, job, next } = await searchParams;
  const isForPlans = isNextPlans(next) && arePlansOn();
  const jobId = sharedJobId(job);
  const user = await getCurrentUser();
  if (user) {
    if (jobId && user.kind === 'candidate') redirect(sharedJobPath(jobId));
    redirect(isForPlans ? choosePath(user.kind) : homePathFor(user.kind));
  }
  if (await getCurrentStaff()) redirect('/staff');
  const config = getConfig();
  // Nothing on the page tells a job that cannot be shown from a number with none.
  const shared = await sharedRole(jobId);
  const privately = `${config.appName} is private for now. Codes go only to invited email addresses.`;
  const came = await readCameBy();
  const [pitchTo, invite] = await Promise.all([
    as === 'hiring' ? companyOfPitchPage(came.pitch) : null,
    readInvite(came.friend),
  ]);
  const inviter = invite?.inviterName ?? 'A friend';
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
          : jobId
            ? // The same words for a closed one, one from a job board and a number with none.
              {
                title: 'Sign in to look for this job',
                text: 'It may be closed. If it is still open, you go straight to it. If not, you can look at others that fit you.',
                isAlone: true,
              }
            : undefined
      }
      note={
        config.invitedEmails ? (
          privately
        ) : (
          <>
            <b data-for="candidate">No account yet? This starts one, free.</b>
            <b data-for="hiring">No account yet? This starts one for your team, free.</b> We email
            you a code, no password.
          </>
        )
      }
      terms={<Terms />}
      job={jobId ?? undefined}
      isForPlans={isForPlans}
      startAs={as === 'hiring' ? 'hiring' : 'candidate'}
      say={{
        ...(pitchTo && {
          hiring: {
            title: `Open the pitch to ${pitchTo}`,
            text: `Use your work email at ${pitchTo}. The code we send is also the check that you work there.`,
          },
        }),
        ...(invite && {
          candidate: {
            title: `${inviter} invited you`,
            text: 'Pick a job that fits. We write a case study for it from your own work, and you send it.',
          },
        }),
      }}
      after={
        invite ? (
          <form action={forgetInviteAction} className={styles.invited} data-for="candidate">
            <p>
              {inviter} will see your first name, that you joined, and when you send a first pitch.
              Nothing else.
            </p>
            <button type="submit">Join without the invite</button>
          </form>
        ) : null
      }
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
          <Link href="/see-how-it-works" className={styles.how}>
            <span>
              New here? <b>See how it works</b>
            </span>
            <Icon name="next" size="sm" />
          </Link>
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
