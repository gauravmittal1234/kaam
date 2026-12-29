import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { readStopLink } from '@/modules/job-search';
import { LinkCard } from '../../waitlist/LinkCard';
import { stopJobEmailsAction } from '../actions';

/** `src/proxy.ts` adds no-referrer and no-store: the address is what lets someone in here. */
export const metadata: Metadata = {
  title: 'Stop job emails',
  robots: { index: false, follow: false },
};

/** Opening this page changes nothing: mail scanners open links. The button does. */
export default async function StopJobEmailsPage({ params }: PageProps<'/stop-job-emails/[token]'>) {
  const { token } = await params;
  const state = await readStopLink(token);
  const { appName } = getConfig();
  return (
    <>
      <TopBar appName={appName} homeHref="/" />
      <Shell>
        <LinkCard
          action={stopJobEmailsAction}
          token={token}
          isDead={state !== 'on'}
          ask={{
            title: 'Stop the emails about new jobs?',
            body: 'No more email about your searches or the companies you follow. The searches stay where they are.',
          }}
          button="Stop these emails"
          done={{
            title: 'The emails are off',
            body: 'You can turn them on again on All jobs.',
          }}
          dead={
            state === 'off'
              ? {
                  title: 'These emails are off already',
                  body: 'Nothing more to do. You can turn them on again on All jobs.',
                }
              : {
                  title: 'This link does not work',
                  body: 'Copy the whole link from the email, or turn the emails off on All jobs, under Your searches.',
                }
          }
          home={
            <ButtonLink href="/jobs" variant="quiet">
              Open All jobs
            </ButtonLink>
          }
        />
      </Shell>
    </>
  );
}
