import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink } from '@/components/ui';
import { readWayBack } from '@/lib/auth/way-back';
import { getConfig } from '@/lib/config';
import { LinkCard } from '../../waitlist/LinkCard';
import { notMeAction } from '../actions';

/** `src/proxy.ts` adds no-referrer and no-store: the address is what lets someone in here. */
export const metadata: Metadata = {
  title: 'This was not me',
  robots: { index: false, follow: false },
};

/** Opening this page changes nothing: mail scanners open links. The button does. */
export default async function NotMePage({ params }: PageProps<'/not-me/[token]'>) {
  const { token } = await params;
  const state = await readWayBack(token);
  const { appName, waitlist } = getConfig();
  return (
    <>
      <TopBar appName={appName} homeHref="/" />
      <Shell>
        <LinkCard
          action={notMeAction}
          token={token}
          isDead={state !== 'open'}
          ask={{
            title: 'Take your account back?',
            body: 'It signs in with this email address again. Everybody is signed out, and AI apps and browsers are disconnected.',
          }}
          button="This was not me"
          done={{
            title: 'Your account is safe',
            body: 'Everybody is signed out. We sent the next step to this email address.',
          }}
          dead={{
            title: 'This link does not work',
            body: `It works once, for 7 days.${waitlist.contactEmail ? ` If someone is in your account, write to ${waitlist.contactEmail}.` : ''}`,
          }}
          home={
            <ButtonLink href="/sign-in" variant="primary">
              Sign in
            </ButtonLink>
          }
        />
      </Shell>
    </>
  );
}
