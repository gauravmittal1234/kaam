import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { readStopLink } from '@/modules/picks';
import { LinkCard } from '../../waitlist/LinkCard';
import { stopPicksAction } from '../actions';

/** `src/proxy.ts` adds no-referrer and no-store: the address is what lets someone in here. */
export const metadata: Metadata = {
  title: 'Stop morning picks',
  robots: { index: false, follow: false },
};

/** Opening this page changes nothing: mail scanners open links. The button does. */
export default async function StopPicksPage({ params }: PageProps<'/stop-picks/[token]'>) {
  const { token } = await params;
  const state = await readStopLink(token);
  const { appName } = getConfig();
  return (
    <>
      <TopBar appName={appName} homeHref="/" />
      <Shell>
        <LinkCard
          action={stopPicksAction}
          token={token}
          isDead={state !== 'on'}
          ask={{
            title: 'Stop the morning email?',
            body: 'No more new jobs by email in the morning. Your account and your matches stay as they are.',
          }}
          button="Stop these emails"
          done={{
            title: 'The morning email is off',
            body: 'You can turn it on again in Preferences.',
          }}
          dead={
            state === 'off'
              ? {
                  title: 'The morning email is off already',
                  body: 'Nothing more to do. You can turn it on again in Preferences.',
                }
              : {
                  title: 'This link does not work',
                  body: 'Copy the whole link from the email, or turn the morning email off in Preferences.',
                }
          }
          home={
            <ButtonLink href="/preferences#emails" variant="quiet">
              Open Preferences
            </ButtonLink>
          }
        />
      </Shell>
    </>
  );
}
