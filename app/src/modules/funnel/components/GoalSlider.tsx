'use client';

import { WEEKLY_GOAL } from '../rates';
import styles from './plan.module.css';

/** The goal in one control: the same number the handles on the drawing move. */
export function GoalSlider({
  value,
  words,
  onChange,
}: {
  value: number;
  /** What it brings, read out with the number. */
  words: string;
  onChange: (value: number) => void;
}) {
  const part = (value - WEEKLY_GOAL.min) / (WEEKLY_GOAL.max - WEEKLY_GOAL.min);
  return (
    <div className={styles.goal} data-tip="plan-goal">
      <div className={styles.goalHead}>
        <label htmlFor="weekly-goal">Pitches a week</label>
        <output htmlFor="weekly-goal">{value}</output>
      </div>
      <div className={styles.slider}>
        <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
          <rect className={styles.track} width="100" height="6" />
          <rect className={styles.bar} width={part * 100} height="6" />
        </svg>
        <input
          id="weekly-goal"
          type="range"
          min={WEEKLY_GOAL.min}
          max={WEEKLY_GOAL.max}
          value={value}
          aria-valuetext={`${value} a week. ${words}`}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>
    </div>
  );
}
