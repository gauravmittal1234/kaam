'use client';

import { Shell } from '@/components/shell/Shell';
import { Button, Card, EmptyState } from '@/components/ui';

/** Shown when a screen fails to load. The detail stays in the server log. */
export default function ErrorScreen({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Shell narrow>
      <Card>
        <EmptyState
          title="Something went wrong"
          tall
          action={<Button onClick={reset}>Try again</Button>}
        >
          This screen could not load. Try again in a moment.
        </EmptyState>
      </Card>
    </Shell>
  );
}
