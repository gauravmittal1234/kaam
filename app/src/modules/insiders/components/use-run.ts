'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

type Result = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and read the screen again when it worked. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T extends object>(
    action: () => Promise<({ ok: true } & T) | { ok: false; error: string }>,
    after?: (result: { ok: true } & T) => void,
  ) => {
    setError(null);
    start(async () => {
      let result: (({ ok: true } & T) | { ok: false; error: string }) & Result;
      try {
        result = await action();
      } catch {
        setError('That did not reach Rolish. Check your connection and try again.');
        return;
      }
      if (!result.ok) {
        setError(result.error);
        // What is on screen may be what was refused: a slot that is gone, say.
        router.refresh();
        return;
      }
      after?.(result);
      router.refresh();
    });
  };
  return { pending, error, run };
}
