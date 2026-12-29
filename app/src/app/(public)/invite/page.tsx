import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Card } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { inviteNotice, isInviteRequestOn } from '@/modules/waitlist';
import { InviteForm } from './InviteForm';
import styles from './invite.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ask for an invite',
  description: 'Leave your email address, and Rolish writes to you when there is a place for you.',
  robots: { index: false, follow: false },
};

/** Open to anyone, so it is a page that does not exist until INVITE_REQUESTS_ENABLED=1. */
export default async function InvitePage({ searchParams }: PageProps<'/invite'>) {
  if (!isInviteRequestOn()) notFound();
  const { as } = await searchParams;
  const { appName } = getConfig();
  const notice = inviteNotice();
  return (
    <>
      <TopBar appName={appName} homeHref="/invite" hasSignIn />
      <Shell>
        <div className={styles.page}>
          <div>
            <header className={styles.head}>
              <h1>Ask for an invite</h1>
              <p>
                {appName} is in private testing, and people are let in a few at a time. Asking does
                not open an account, and we cannot say when your turn comes.
              </p>
            </header>
            <Card className={styles.card}>
              <InviteForm
                startAs={as === 'hiring' ? 'hiring' : 'candidate'}
                notice={{ version: notice.version, agree: notice.agree }}
              />
            </Card>
            <p className={styles.foot}>
              Already invited? <Link href="/sign-in">Sign in</Link>
            </p>
          </div>
          <section className={styles.notice} aria-labelledby="notice-title">
            <h2 id="notice-title">{notice.title}</h2>
            <dl>
              {notice.items.map(([heading, words]) => (
                <div key={heading}>
                  <dt>{heading}</dt>
                  <dd>{words}</dd>
                </div>
              ))}
            </dl>
            <Link href="/invite/remove">Remove my address</Link>
          </section>
        </div>
      </Shell>
    </>
  );
}
