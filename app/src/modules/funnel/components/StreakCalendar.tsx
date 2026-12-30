import { Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { writeDay } from '@/lib/india-time';
import type { StreakWeek } from '../weeks';
import styles from './plan.module.css';

const NAMES = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** "21 Dec" */
const short = (day: string) => writeDay(day).split(' ').slice(1, 3).join(' ');

/** Every day something went out, this week on top. A week that met the goal gets its tick. */
export function StreakCalendar({
  weeks,
  goal,
  today,
  streak,
}: {
  weeks: StreakWeek[];
  goal: number;
  /** YYYY-MM-DD, in India. */
  today: string;
  streak: number;
}) {
  return (
    <div className={styles.streak} data-testid="funnel-weeks">
      <p className={styles.streakHead}>
        <b>{streak}</b>
        <span>
          {streak === 0
            ? 'weeks in a row'
            : streak === 1
              ? 'week with a pitch sent'
              : 'weeks in a row with a pitch sent'}
          <span className={phone.wide}>
            {streak === 0
              ? '. Send one pitch to start.'
              : streak === 1
                ? '. Send one next week to keep it.'
                : null}
          </span>
        </span>
      </p>
      <div className={styles.names} aria-hidden="true">
        <span />
        {NAMES.map((name, index) => (
          <span key={index}>{name}</span>
        ))}
        <span />
      </div>
      <ol className={styles.weekRows}>
        {weeks.map((week, row) => {
          const isMet = week.count >= goal;
          return (
            <li key={week.monday} data-now={row === 0 || undefined}>
              <span className={styles.weekName}>
                {row === 0 ? 'This week' : short(week.monday)}
              </span>
              {week.days.map(({ day, count }) => (
                <span
                  key={day}
                  className={styles.day}
                  data-level={Math.min(3, count)}
                  data-today={day === today || undefined}
                  data-ahead={day > today || undefined}
                  title={count > 0 ? `${count} sent, ${writeDay(day)}` : undefined}
                  aria-hidden="true"
                >
                  {count > 0 ? count : null}
                </span>
              ))}
              <span className={styles.weekSum} data-met={isMet || undefined}>
                <span aria-hidden="true">
                  {week.count}/{goal}
                </span>
                {isMet ? <Icon name="check" size="sm" /> : null}
                <span className="visually-hidden">
                  {week.count} sent, {isMet ? 'goal reached' : `goal ${goal}`}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
