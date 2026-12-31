'use client';

import { useState, useTransition } from 'react';
import { saveFunnelGoalsAction } from '@/app/actions/funnel';
import { reach } from '@/components/forms';
import { Button } from '@/components/ui';
import styles from './path.module.css';

/** The weekly goal, chosen on Home: each choice says where it usually leads. */
export function GoalPicker({
  options,
  usual,
}: {
  options: { value: number; leadsTo: string }[];
  usual: number;
}) {
  const [value, setValue] = useState(usual);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className={styles.goal}
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          const result = await reach(() => saveFunnelGoalsAction({ weeklyGoal: value }));
          if (!result.ok) setError(result.error);
        });
      }}
    >
      <fieldset>
        <legend>Applications a week</legend>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name="weeklyGoal"
              value={option.value}
              checked={option.value === value}
              onChange={() => setValue(option.value)}
            />
            <b>{option.value}</b>
            <span>{option.leadsTo}</span>
          </label>
        ))}
      </fieldset>
      {error ? <p role="alert">{error}</p> : null}
      <Button type="submit" variant="primary" busy={pending} block>
        Set my goal
      </Button>
    </form>
  );
}
