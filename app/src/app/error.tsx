'use client';

import { ScreenError } from '@/components/shell/ScreenError';
import { Shell } from '@/components/shell/Shell';

/** For what no group of screens has answered itself. */
export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <Shell>
      <ScreenError reset={reset} />
    </Shell>
  );
}
