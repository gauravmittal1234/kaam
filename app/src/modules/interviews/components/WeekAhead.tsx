import Link from 'next/link';
import { ButtonLink, Icon } from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { dayParts, daysFrom } from '../week';
import type { DayMark } from './MonthStrip';
import styles from './week-ahead.module.css';

/** What a day shows before it says "and 2 more". */
const SHOWN = 2;

const RANK: Record<DayMark['kind'], number> = { booked: 0, answer: 1, offered: 2 };

/** What is fixed first, and all the times of one invitation as one line. */
function onDay(marks: DayMark[], day: string): DayMark[] {
  const lines: DayMark[] = [];
  const offered = new Map<string, number>();
  for (const mark of marks.filter((item) => item.day === day)) {
    if (mark.kind !== 'offered') {
      lines.push(mark);
      continue;
    }
    const id = `${mark.href} ${mark.name}`;
    const count = (offered.get(id) ?? 0) + 1;
    offered.set(id, count);
    if (count === 1) lines.push({ ...mark, key: id });
    else {
      const line = lines.find((item) => item.key === id) as DayMark;
      line.short = `${count} times`;
      line.text = `${count} times to choose from with ${mark.name}, ${writeNearDay(day)}`;
    }
  }
  return lines.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
}

/** The next seven days beside each other, with what is on them. On a phone, a line for each. */
export function WeekAhead({ today, marks }: { today: string; marks: DayMark[] }) {
  const days = daysFrom(today, 7);
  const isQuiet = !marks.some((mark) => days.includes(mark.day));
  return (
    <section className={styles.week} data-edge aria-labelledby="week-title" data-testid="home-week">
      <header>
        <h2 id="week-title">Your week</h2>
        <ButtonLink href="/offers" size="sm" variant="tonal">
          Calendar
        </ButtonLink>
      </header>
      <ol>
        {days.map((day) => {
          const here = onDay(marks, day);
          const { weekday, date } = dayParts(day);
          const isToday = day === today;
          return (
            <li key={day} data-today={isToday || undefined} data-has={here.length > 0 || undefined}>
              <span className={styles.date}>
                <span className="visually-hidden">{writeNearDay(day)}</span>
                <span aria-hidden="true">{weekday}</span>
                <b aria-hidden="true">{date}</b>
              </span>
              <div>
                {here.slice(0, SHOWN).map((mark) => (
                  <Link
                    key={mark.key}
                    href={mark.href}
                    className={styles.mark}
                    data-kind={mark.kind}
                    title={mark.text}
                    aria-label={mark.text}
                  >
                    <b>{mark.short}</b>
                    <span>{mark.name}</span>
                    <Icon name="next" size="sm" />
                  </Link>
                ))}
                {here.length > SHOWN ? (
                  <span className={styles.more}>and {here.length - SHOWN} more</span>
                ) : null}
                {isToday && here.length === 0 ? (
                  <span className={styles.more}>
                    {isQuiet ? 'Nothing booked this week' : 'Nothing today'}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
