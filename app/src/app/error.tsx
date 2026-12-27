'use client';

import { MessagePage } from '@/components/forms/MessagePage';
import { Shell } from '@/components/shell/Shell';
import { Button } from '@/components/ui';

/** Shown when a screen fails to load. The detail stays in the server log. */
export default function ErrorScreen({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Shell>
      <MessagePage
        title="Something went wrong"
        icon="alert"
        action={
          <Button variant="primary" onClick={reset}>
            Try again
          </Button>
        }
      >
        This screen could not load. Try again in a moment.
      </MessagePage>
    </Shell>
  );
}
