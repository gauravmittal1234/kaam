'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import styles from './forms.module.css';

export type ActionOutcome = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and re-read the screen when it worked. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = <T extends ActionOutcome>(
    action: () => Promise<T>,
    after?: (result: Extract<T, { ok: true }>) => void,
  ) => {
    setError(null);
    start(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        // What is on screen may be what went out of date, so it is read again too.
        router.refresh();
        return;
      }
      after?.(result as Extract<T, { ok: true }>);
      router.refresh();
    });
  };
  return { pending, error, run, setError };
}

export function Problem({ error }: { error: string | null }) {
  return (
    <p role="alert" className={styles.problem} hidden={!error}>
      {error}
    </p>
  );
}
