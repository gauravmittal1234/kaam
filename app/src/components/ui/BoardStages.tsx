'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './Board.module.css';

/**
 * On a phone a board shows one stage at a time: these name all of them, say how many are in each,
 * mark the one on screen and go to the one that is pressed. Not there on a wide screen.
 */
export function BoardStages({
  stages,
}: {
  stages: { key: string; title: string; count: number }[];
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(stages[0]?.key);
  const columnOf = (key: string) =>
    bar.current?.parentElement?.querySelector<HTMLElement>(`section[data-stage="${key}"]`);

  useEffect(() => {
    const board = bar.current?.nextElementSibling;
    if (!board) return;
    const seen = new Map<Element, number>();
    const watch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target, entry.intersectionRatio);
        const [most] = [...seen].sort((a, b) => b[1] - a[1]);
        const key = most?.[0].getAttribute('data-stage');
        if (most && key && most[1] > 0.5) setCurrent(key);
      },
      { root: board, threshold: [0, 0.5, 0.75, 1] },
    );
    for (const column of board.querySelectorAll('section[data-stage]')) watch.observe(column);
    return () => watch.disconnect();
  }, []);

  // The mark stays in sight when the stages do not all fit.
  useEffect(() => {
    const row = bar.current;
    const button = row?.querySelector<HTMLElement>('[aria-current]');
    if (row && button)
      row.scrollLeft = button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2;
  }, [current]);

  return (
    <div ref={bar} className={styles.stages} role="group" aria-label="Go to a stage">
      {stages.map(({ key, title, count }) => (
        <button
          key={key}
          type="button"
          aria-current={key === current ? 'true' : undefined}
          onClick={() => {
            const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            columnOf(key)?.scrollIntoView({
              behavior: isCalm ? 'auto' : 'smooth',
              block: 'nearest',
              inline: 'start',
            });
          }}
        >
          {title} <span>{count.toLocaleString('en-IN')}</span>
        </button>
      ))}
    </div>
  );
}
