'use client';

import { useState } from 'react';
import type { Week } from '../build';
import styles from './week-columns.module.css';

const short = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

/**
 * Jobs opened, a column for each week: solid for those still open, pale for those closed since.
 * One column is always read out in words; pointing at another, or the arrow keys, moves it.
 */
export function WeekColumns({ weeks, now }: { weeks: Week[]; now: number }) {
  const [at, setAt] = useState(weeks.length - 1);
  const most = Math.max(1, ...weeks.map((week) => week.opened));
  const week = weeks[at];
  if (!week) return null;
  const isRunning = now - week.from < 7 * 86_400_000;
  const words = `${isRunning ? 'This week' : `Week of ${short.format(week.from)}`}: ${week.opened} opened${
    week.opened > week.stillOpen ? `, ${week.stillOpen} still open` : ''
  }`;
  return (
    <div className={styles.weeks}>
      <div
        className={styles.plot}
        role="slider"
        tabIndex={0}
        aria-label="Jobs opened by week"
        aria-valuemin={1}
        aria-valuemax={weeks.length}
        aria-valuenow={at + 1}
        aria-valuetext={words}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          setAt(Math.min(weeks.length - 1, Math.max(0, at + step)));
        }}
      >
        {weeks.map((each, index) => {
          const height = (100 * each.opened) / most;
          const open = (100 * each.stillOpen) / most;
          return (
            <span
              key={each.from}
              data-on={index === at || undefined}
              onPointerEnter={() => setAt(index)}
              onPointerDown={() => setAt(index)}
            >
              <svg aria-hidden="true" width="100%" height="100%">
                <rect y="97%" width="100%" height="3%" data-base="" />
                {each.opened > 0 ? (
                  <>
                    <rect
                      y={`${100 - height}%`}
                      width="100%"
                      height={`${height}%`}
                      rx="3"
                      data-closed=""
                    />
                    <rect y={`${100 - open}%`} width="100%" height={`${open}%`} rx="3" />
                  </>
                ) : null}
              </svg>
            </span>
          );
        })}
      </div>
      <p>{words}</p>
    </div>
  );
}
