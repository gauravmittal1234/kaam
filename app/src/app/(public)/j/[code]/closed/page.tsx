import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import { Brand } from '@/components/shell/TopBar';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getCurrentUser, homePathFor } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { closedShareTitle, openRoleShare, sharePath } from '@/modules/growth';
import { similarJobsLink } from '@/modules/job-pages';
import styles from '../../../p/[token]/not-found.module.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'This job is not open',
  robots: { index: false, follow: false },
};

/** "Senior Product Manager, Payouts" is looked for as "Senior Product Manager". */
const searchWords = (title: string) => title.split(/[,(|]| [-–] /)[0]!.trim();

/** Where a team's link ends once its role is closed, or when the link was cut short. */
export default async function SharedRoleClosedPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  // Opened again since: the link works.
  if (await openRoleShare(code)) redirect(sharePath(code));
  const [title, user] = await Promise.all([closedShareTitle(code), getCurrentUser()]);
  const { appName } = getConfig();
  const isCandidate = user?.kind === 'candidate';
  const similar = isCandidate
    ? `/jobs${title ? `?q=${encodeURIComponent(searchWords(title))}` : ''}`
    : similarJobsLink(title);
  return (
    <div className={styles.page}>
      <header className={styles.brand}>
        <Brand appName={appName} href="/" />
      </header>
      <Shell narrow>
        <StatusPage
          title={title ? 'This job is closed' : 'We could not find this job'}
          art="nothing"
          action={
            <ButtonLink
              href={similar ?? (user ? homePathFor(user.kind) : '/')}
              variant="primary"
              prefetch={false}
            >
              {!similar ? `Go to ${appName}` : title ? 'See similar open jobs' : 'See open jobs'}
            </ButtonLink>
          }
        >
          {title
            ? 'The company takes no more applications for it.'
            : 'The link may be cut short, or the job is not open any more.'}
        </StatusPage>
      </Shell>
    </div>
  );
}
