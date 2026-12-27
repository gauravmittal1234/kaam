import type { Metadata } from 'next';
import { MessagePage } from '@/components/forms/MessagePage';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink } from '@/components/ui';
import { getConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell>
        <MessagePage
          title="Page not found"
          icon="search"
          action={
            <ButtonLink href="/" variant="primary">
              Go to the start
            </ButtonLink>
          }
        >
          This address does not lead anywhere. The page may have moved, or the link may be cut
          short.
        </MessagePage>
      </Shell>
    </>
  );
}
