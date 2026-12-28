import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';
import { WrongAddress } from './WrongAddress';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell>
        <StatusPage
          title="This page was not found"
          art="lost"
          action={
            <ButtonLink href="/" variant="primary">
              Go to your home
            </ButtonLink>
          }
        >
          There is nothing at <WrongAddress />. The link may be old, or cut short.
        </StatusPage>
      </Shell>
    </>
  );
}
