import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell>
        <StatusPage
          title="Page not found"
          art="nothing"
          action={
            <ButtonLink href="/" variant="primary">
              Go to your home
            </ButtonLink>
          }
        >
          The link may be old, or cut short.
        </StatusPage>
      </Shell>
    </>
  );
}
