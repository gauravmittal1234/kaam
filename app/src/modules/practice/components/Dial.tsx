import type { ReactNode } from 'react';
import { MAX_SECONDS } from '../types';
import styles from './stage.module.css';

/**
 * The one who asks, without pretending to be a person: a round instrument that listens. Its
 * inner rays move with the sound of the voice, its outer ring is the time, and the marigold
 * part of the ring is where a good answer to this question usually ends.
 */

export type DialMood = 'waiting' | 'listening' | 'thinking' | 'done';

const SIZE = 320;
const MID = SIZE / 2;
const RING = 146;
/** Open at the foot, like a gauge. */
const FROM = -140;
const SPAN = 280;
const RAYS = 72;
const INNER = 92;
const LONGEST = 34;

const round = (value: number) => Math.round(value * 100) / 100;
const at = (degrees: number, radius: number): [number, number] => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return [round(MID + Math.cos(angle) * radius), round(MID + Math.sin(angle) * radius)];
};
const turnOf = (seconds: number) => FROM + (Math.min(seconds, MAX_SECONDS) / MAX_SECONDS) * SPAN;

function arc(from: number, to: number): string {
  const [x1, y1] = at(from, RING);
  const [x2, y2] = at(to, RING);
  return `M${x1} ${y1}A${RING} ${RING} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

/** Newest at the top, older ones running down both sides. */
const lengthOf = (levels: number[], ray: number) => {
  const away = Math.min(ray, RAYS - ray);
  return levels[levels.length - 1 - away] ?? 0;
};

export function Dial({
  mood,
  seconds,
  levels,
  range,
  children,
}: {
  mood: DialMood;
  seconds: number;
  levels: number[];
  range: { from: number; to: number };
  children?: ReactNode;
}) {
  const now = turnOf(seconds);
  return (
    <div className={styles.dial} data-mood={mood}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle cx={MID} cy={MID} r={INNER - 8} className={styles.core} />
        <g className={styles.rays}>
          {Array.from({ length: RAYS }, (_, ray) => {
            const turn = (ray / RAYS) * 360;
            const [x1, y1] = at(turn, INNER);
            const [x2, y2] = at(turn, INNER + 3 + lengthOf(levels, ray) * LONGEST);
            return <line key={ray} x1={x1} y1={y1} x2={x2} y2={y2} data-of={ray % 6} />;
          })}
        </g>
        <path d={arc(FROM, FROM + SPAN)} className={styles.ring} />
        <path d={arc(turnOf(range.from), turnOf(range.to))} className={styles.goal} />
        {seconds > 0 ? (
          <path d={arc(FROM, Math.max(FROM + 0.5, now))} className={styles.gone} />
        ) : null}
        {seconds > 0 ? (
          <circle cx={at(now, RING)[0]} cy={at(now, RING)[1]} r="7" className={styles.hand} />
        ) : null}
      </svg>
      <div className={styles.inDial}>{children}</div>
    </div>
  );
}
