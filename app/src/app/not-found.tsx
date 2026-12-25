import type { Metadata } from 'next';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { ButtonLink, Card, EmptyState } from '@/components/ui';
import { getConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <>
      <TopBar appName={getConfig().appName} homeHref="/" />
      <Shell narrow>
        <Card>
          <EmptyState
            title="Page not found"
            tall
            action={<ButtonLink href="/">Go to the start</ButtonLink>}
          >
            This address does not lead anywhere.
          </EmptyState>
        </Card>
      </Shell>
    </>
  );
}
