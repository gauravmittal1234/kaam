'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui';
import { writeMoney } from '@/lib/rupees';
import type { PaySpread } from '../build';
import styles from './market.module.css';

const LAKH = 100_000;
const money = (amount: number) =>
  writeMoney({ min: Math.round(amount / LAKH) * LAKH, max: Math.round(amount / LAKH) * LAKH }).text;
const exact = (amount: number) => writeMoney({ min: amount, max: amount }).text;

/** A round step that gives four to seven marks. */
function marksOf(from: number, to: number): number[] {
  const step =
    [5, 10, 20, 25, 50, 100, 200]
      .map((lakh) => lakh * LAKH)
      .find((each) => (to - from) / each <= 6) ?? 500 * LAKH;
  const marks = [];
  for (let at = Math.ceil(from / step) * step; at <= to; at += step) marks.push(at);
  return marks;
}

/**
 * What postings say they pay, as a hill: at every sum, how many of their ranges hold it. The line
 * can be moved along, and stands at the reader's own pay first. Their pay never leaves the page.
 */
export function PayCurve({
  spread: { points, median, lowerMid, upperMid },
  current,
  wanted,
}: {
  spread: PaySpread;
  current: number | null;
  wanted: number | null;
}) {
  const [isHidden, setHidden] = useState(false);
  const own = isHidden
    ? []
    : ([
        ['Your pay now', current],
        ['Your minimum', wanted],
      ].filter(([, amount]) => amount !== null) as [string, number][]);
  // The drawing is as wide as the postings and their own pay need, so nothing falls off it. A
  // hidden figure must not be told by the width: the drawing then is as wide as without it.
  const all = [
    ...points.flatMap((point) => [point.low, point.top]),
    ...own.map(([, amount]) => amount),
  ];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const room = Math.max((high - low) * 0.06, 2 * LAKH);
  const from = Math.max(0, Math.floor((low - room) / LAKH) * LAKH);
  const to = Math.ceil((high + room) / LAKH) * LAKH;
  const [picked, setPicked] = useState<number | null>(null);
  const at = Math.min(to, Math.max(from, picked ?? own[0]?.[1] ?? median));
  const x = (amount: number) => (100 * (amount - from)) / (to - from);

  const { path, most } = useMemo(() => {
    const holds = (amount: number) =>
      points.filter((point) => point.low <= amount && amount <= point.top).length;
    const edges = [...new Set(points.flatMap((point) => [point.low, point.top + 1]))].sort(
      (a, b) => a - b,
    );
    const heights = edges.map(holds);
    const tallest = Math.max(1, ...heights);
    let line = 'M0 100';
    let height = 0;
    edges.forEach((edge, index) => {
      const across = (1000 * (edge - from)) / (to - from);
      line += ` L${across.toFixed(1)} ${100 - (92 * height) / tallest}`;
      height = heights[index] ?? 0;
      line += ` L${across.toFixed(1)} ${100 - (92 * height) / tallest}`;
    });
    return { path: `${line} L1000 100 Z`, most: tallest };
  }, [points, from, to]);

  const within = points.filter((point) => point.low <= at && at <= point.top).length;
  const above = points.filter((point) => point.low > at).length;
  const reach = within + above;
  const below = points.length - reach;
  const words = `${reach} of ${points.length} postings reach ${money(at)}`;
  const top = 100 - (92 * within) / most;
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setPicked(Math.round((from + share * (to - from)) / LAKH) * LAKH);
  };
  return (
    <div className={styles.pay}>
      <div className={styles.read}>
        <p aria-live="polite">
          <b>{words}</b>
          <span>
            {above > 0
              ? `${above} ${above === 1 ? 'starts' : 'start'} above it.`
              : 'None starts above it.'}{' '}
            {below > 0 ? `${below} ${below === 1 ? 'ends' : 'end'} below it.` : ''}
          </span>
        </p>
        {current !== null || wanted !== null ? (
          <Button size="sm" variant="ghost" onClick={() => setHidden(!isHidden)}>
            {isHidden ? 'Show my pay' : 'Hide my pay'}
          </Button>
        ) : null}
      </div>
      <div
        className={styles.hill}
        role="slider"
        tabIndex={0}
        aria-label="How many postings reach a sum"
        aria-valuemin={from / LAKH}
        aria-valuemax={to / LAKH}
        aria-valuenow={Math.round(at / LAKH)}
        aria-valuetext={words}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setPicked(null)}
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
          if (!step) return;
          event.preventDefault();
          setPicked(Math.min(to, Math.max(from, at + step * LAKH)));
        }}
      >
        <svg width="100%" height="100%" aria-hidden="true">
          <rect
            x={`${x(lowerMid)}%`}
            width={`${x(upperMid) - x(lowerMid)}%`}
            height="100%"
            data-mid=""
          />
          <svg viewBox="0 0 1000 100" width="100%" height="100%" preserveAspectRatio="none">
            <path d={path} />
          </svg>
          <line x1={`${x(median)}%`} x2={`${x(median)}%`} y1="0" y2="100%" data-median="" />
          {own.map(([label, amount]) => (
            <line
              key={label}
              x1={`${x(amount)}%`}
              x2={`${x(amount)}%`}
              y1="0"
              y2="100%"
              data-own=""
            />
          ))}
          <line x1={`${x(at)}%`} x2={`${x(at)}%`} y1="0" y2="100%" data-at="" />
          <circle cx={`${x(at)}%`} cy={`${top}%`} r="6" />
        </svg>
        <svg width="100%" height="24" aria-hidden="true" data-axis="">
          {marksOf(from, to)
            .filter((mark) => x(mark) > 5 && x(mark) < 95)
            .map((mark) => (
              <text key={mark} x={`${x(mark)}%`} y="17" textAnchor="middle">
                {money(mark)}
              </text>
            ))}
        </svg>
      </div>
      <dl className={styles.key}>
        <div data-kind="mid">
          <dt>Middle half</dt>
          <dd>
            {
              writeMoney({
                min: Math.round(lowerMid / LAKH) * LAKH,
                max: Math.round(upperMid / LAKH) * LAKH,
              }).text
            }
          </dd>
        </div>
        <div data-kind="median">
          <dt>Middle posting</dt>
          <dd>{money(median)}</dd>
        </div>
        {own.map(([label, amount]) => (
          <div key={label} data-kind="own">
            <dt>{label}</dt>
            <dd>{exact(amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
