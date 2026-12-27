'use client';

import { Button, ButtonLink, StatusPage } from '@/components/ui';

/** A screen that could not load, inside its own bars. The detail stays in the server log. */
export function ScreenError({ reset, homeHref }: { reset: () => void; homeHref?: string }) {
  return (
    <StatusPage
      title="This screen did not load"
      art="unplugged"
      action={
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
      }
      other={
        homeHref ? (
          <ButtonLink href={homeHref} variant="ghost">
            Go to your home
          </ButtonLink>
        ) : null
      }
    >
      Something went wrong on our side. Nothing you saved is lost.
    </StatusPage>
  );
}
