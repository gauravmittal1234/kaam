import { writeDay } from '@/lib/india-time';
import type { Week } from '../weeks';
import styles from './funnel.module.css';

const WIDTH = 276;
const HEIGHT = 104;
const TOP = 20;
const BAR = 20;

/** "21 Dec" */
const short = (day: string) => writeDay(day).split(' ').slice(1, 3).join(' ');

/** Applications sent in each week, against the goal. */
export function WeeksChart({ weeks, goal }: { weeks: Week[]; goal: number }) {
  const most = Math.max(goal, ...weeks.map((week) => week.count));
  const tall = (count: number) => (count / most) * (HEIGHT - TOP);
  const column = WIDTH / weeks.length;
  const line = HEIGHT - tall(goal);
  return (
    <figure className={styles.weeks} data-testid="funnel-weeks">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + 20}`} aria-hidden="true">
        <path className={styles.base} d={`M0 ${HEIGHT}H${WIDTH}`} />
        <path className={styles.goal} d={`M0 ${line}H${WIDTH}`} />
        {weeks.map((week, index) => {
          const isNow = index === weeks.length - 1;
          const x = index * column + (column - BAR) / 2;
          const height = tall(week.count);
          const corner = Math.min(4, height);
          return (
            <g key={week.monday} data-now={isNow || undefined}>
              {height > 0 ? (
                <path
                  className={styles.weekBar}
                  d={`M${x} ${HEIGHT}V${HEIGHT - height + corner}q0 ${-corner} ${corner} ${-corner}h${BAR - 2 * corner}q${corner} 0 ${corner} ${corner}V${HEIGHT}Z`}
                />
              ) : null}
              {week.count > 0 || isNow ? (
                <text x={x + BAR / 2} y={HEIGHT - height - 5} textAnchor="middle">
                  {week.count}
                </text>
              ) : null}
            </g>
          );
        })}
        <text x="0" y={HEIGHT + 17}>
          {short(weeks[0]?.monday ?? '')}
        </text>
        <text x={WIDTH} y={HEIGHT + 17} textAnchor="end">
          This week
        </text>
      </svg>
      <figcaption>
        <span data-mark="goal">Your goal, {goal} a week</span>
      </figcaption>
      <ul className="visually-hidden">
        {weeks.map((week) => (
          <li key={week.monday}>
            Week of {short(week.monday)}: {week.count} sent
          </li>
        ))}
      </ul>
    </figure>
  );
}
