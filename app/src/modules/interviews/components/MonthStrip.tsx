import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui';
import { writeDay } from '@/lib/india-time';
import { addDays, dayParts, daysFrom, spanOfDays } from '../week';
import styles from './month.module.css';
import { OpenMark } from './OnCalendar';

export interface DayMark {
  key: string;
  /** The day in India, as "2026-12-28". */
  day: string;
  kind: 'booked' | 'offered' | 'answer';
  /** What a cell has room for: the time, or "Answer". */
  short: string;
  name: string;
  /** Read out, and shown on hover. */
  text: string;
  href: string;
  /** Opens here, in a drawer, in place of going to `href`. */
  opens?: { title: string; content: ReactNode };
}

const ICON: Record<DayMark['kind'], IconName> = {
  booked: 'calendar',
  offered: 'clock',
  answer: 'rupee',
};
/** Two weeks at least, and as far as there is something, up to six. */
const LEAST_WEEKS = 2;
const MOST_WEEKS = 6;
/** What is later than this is on no day of it. */
export const SHOWN_DAYS = MOST_WEEKS * 7;

/** The next weeks with every interview and answer-by date on its day. */
export function MonthStrip({
  today,
  marks,
  isSample,
}: {
  today: string;
  marks: DayMark[];
  /** Nothing is booked: the marks are made up, and say so. */
  isSample?: boolean;
}) {
  // From today, not from Monday: late in a week most of the first row would be gone by.
  const from = today;
  const last = marks.reduce((far, mark) => (mark.day > far ? mark.day : far), today);
  const weeks = Math.min(
    MOST_WEEKS,
    Math.max(LEAST_WEEKS, Math.floor((Date.parse(last) - Date.parse(from)) / (7 * 86_400_000)) + 1),
  );
  const days = daysFrom(from, weeks * 7);
  return (
    <section
      className={styles.month}
      data-sample={isSample || undefined}
      aria-label={isSample ? 'An example of your calendar' : 'Your calendar'}
      data-testid="month-strip"
    >
      <header className={styles.head}>
        <h2>{spanOfDays(from, addDays(from, weeks * 7 - 1))}</h2>
        {isSample ? (
          <span className={styles.sample}>Example</span>
        ) : (
          <p className={styles.keys}>
            <span data-kind="booked">Interview</span>
            <span data-kind="offered">Times to choose</span>
            <span data-kind="answer">Answer by</span>
          </p>
        )}
      </header>
      <ol className={styles.names} aria-hidden="true">
        {days.slice(0, 7).map((day) => (
          <li key={day}>{dayParts(day).weekday}</li>
        ))}
      </ol>
      <ol className={styles.days}>
        {days.map((day) => {
          const here = marks.filter((mark) => mark.day === day);
          const { date, month } = dayParts(day);
          return (
            <li
              key={day}
              data-today={day === today || undefined}
              data-has={here.length > 0 || undefined}
            >
              <span className={styles.date}>
                <span className="visually-hidden">{writeDay(day)}</span>
                <span aria-hidden="true">
                  {date}
                  {date === '1' ? <small> {month}</small> : null}
                </span>
              </span>
              {here.map((mark) => {
                const words = (
                  <>
                    <Icon name={ICON[mark.kind]} size="sm" />
                    <b>{mark.short}</b>
                    <span>{mark.name}</span>
                  </>
                );
                if (isSample) {
                  return (
                    <span key={mark.key} className={styles.mark} data-kind={mark.kind}>
                      {words}
                    </span>
                  );
                }
                return mark.opens ? (
                  <OpenMark
                    key={mark.key}
                    name={mark.text}
                    title={mark.opens.title}
                    className={styles.mark}
                    kind={mark.kind}
                    label={words}
                  >
                    {mark.opens.content}
                  </OpenMark>
                ) : (
                  <Link
                    key={mark.key}
                    href={mark.href}
                    className={styles.mark}
                    data-kind={mark.kind}
                    title={mark.text}
                    aria-label={mark.text}
                  >
                    {words}
                  </Link>
                );
              })}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
