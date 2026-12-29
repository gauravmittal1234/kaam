'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { isUnreached, reach } from './reach';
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
      const result = await reach(action);
      if (!result.ok) {
        setError(result.error);
        // What is on screen may be what went out of date, so it is read again too.
        if (!isUnreached(result)) router.refresh();
        return;
      }
      after?.(result as Extract<T, { ok: true }>);
      router.refresh();
    });
  };
  return { pending, error, run, setError };
}

/**
 * Comes into view when it appears, clear of the bars at the bottom of a phone. Inside a form it
 * goes as soon as an answer there is changed: it was about what was sent, not about what is being
 * typed now. Sending again shows whatever is wrong then.
 */
export function Problem({ error }: { error: string | null }) {
  const line = useRef<HTMLParagraphElement>(null);
  const [outdated, setOutdated] = useState<string | null>(null);
  if (!error && outdated) setOutdated(null);
  const shown = error === outdated ? null : error;
  useEffect(() => {
    if (shown) line.current?.scrollIntoView({ block: 'nearest' });
  }, [shown]);
  useEffect(() => {
    const form = error ? line.current?.closest('form') : null;
    if (!form) return;
    const change = () => setOutdated(error);
    const send = () => setOutdated(null);
    form.addEventListener('input', change);
    form.addEventListener('submit', send);
    return () => {
      form.removeEventListener('input', change);
      form.removeEventListener('submit', send);
    };
  }, [error]);
  return (
    <p ref={line} role="alert" className={styles.problem} hidden={!shown}>
      {shown}
    </p>
  );
}
