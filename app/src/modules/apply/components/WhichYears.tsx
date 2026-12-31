'use client';

import { saveYearsAction } from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import styles from './apply.module.css';

const years = (count: number) => `${count} ${count === 1 ? 'year' : 'years'}`;

/** Asked once, where their own words and the dates of their jobs do not agree. */
export function WhichYears({ said, counted }: { said: number; counted: number }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const save = (choice: 'said' | 'counted', count: number) =>
    run(
      () => saveYearsAction(choice),
      () => toast(`Forms get ${years(count)}.`),
    );
  return (
    <div className={styles.ask} role="group" aria-label="Your years of work">
      <div className={styles.asks}>
        <b>How many years should forms get?</b>
        <span>
          You wrote {years(said)}. Your job dates add up to {counted}.
        </span>
      </div>
      <div>
        <Button size="sm" variant="primary" busy={pending} onClick={() => save('said', said)}>
          {years(said)}
        </Button>
        <Button size="sm" disabled={pending} onClick={() => save('counted', counted)}>
          {years(counted)}
        </Button>
      </div>
      <Problem error={error} />
    </div>
  );
}
