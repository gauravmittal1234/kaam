'use client';

import { useOptimistic, useTransition, useState } from 'react';
import { useRouter } from 'next/navigation';
import { setPicksOnAction } from '@/app/actions/picks';
import { Problem, reach } from '@/components/forms';
import { Card, CardHeader, useToast } from '@/components/ui';
import type { PicksChoice } from '../index';
import styles from './picks.module.css';

/** The morning email, on Preferences. The switch saves by itself. */
export function MorningCard({ isOn, startsOn }: Pick<PicksChoice, 'isOn' | 'startsOn'>) {
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(isOn);
  const [error, setError] = useState<string | null>(null);
  const change = (next: boolean) =>
    start(async () => {
      show(next);
      setError(null);
      const result = await reach(() => setPicksOnAction(next));
      if (!result.ok) return setError(result.error);
      toast(next ? 'Morning email on.' : 'Morning email off.');
      router.refresh();
    });
  return (
    <Card id="emails" className={styles.card} data-testid="picks-card">
      <CardHeader title="Morning email" subtitle="New jobs that fit you, before your day starts." />
      <div className={styles.section}>
        <label className={styles.switch}>
          <span>Email me new jobs on weekday mornings</span>
          <input
            type="checkbox"
            role="switch"
            checked={shown}
            onChange={(event) => change(event.target.checked)}
          />
          <i aria-hidden="true" />
        </label>
        <p className={styles.small}>
          {shown && startsOn ? `The first can come on ${startsOn}. ` : null}
          Up to three jobs, from 8 am India time. No email on a day with nothing new. A job is never
          sent twice.
        </p>
        <Problem error={error} />
      </div>
    </Card>
  );
}
