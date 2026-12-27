import styles from './staff.module.css';

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const inWords = (text: string) => day.format(new Date(`${text}T00:00:00Z`));
const short = (value: number) => Math.round(value * 100) / 100;

const WIDTH = 280;
const HEIGHT = 64;

/** A bar for each day, the last one dark. The line is the limit, when the days come near it. */
export function DayBars({
  days,
  limit,
}: {
  days: { day: string; dollars: number }[];
  limit: number;
}) {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return null;
  const most = Math.max(...days.map((item) => item.dollars));
  if (most === 0) return <p className={styles.quiet}>Nothing spent in the last two weeks.</p>;
  const top = most > limit / 2 ? Math.max(most, limit) : most;
  const step = WIDTH / days.length;
  return (
    <figure className={styles.days}>
      <svg
        role="img"
        aria-label={`Dollars a day, last ${days.length} days: ${most.toFixed(2)} at most, ${last.dollars.toFixed(2)} today`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      >
        {days.map((item, index) => {
          const height = Math.max(2, (item.dollars / top) * (HEIGHT - 4));
          return (
            <rect
              key={item.day}
              x={short(index * step + 2)}
              y={short(HEIGHT - height)}
              width={short(step - 4)}
              height={short(height)}
              rx="2"
              data-now={item === last || undefined}
            >
              <title>{`${inWords(item.day)}: $${item.dollars.toFixed(2)}`}</title>
            </rect>
          );
        })}
        {top >= limit ? (
          <line
            x1="0"
            x2={WIDTH}
            y1={short(HEIGHT - (limit / top) * (HEIGHT - 4))}
            y2={short(HEIGHT - (limit / top) * (HEIGHT - 4))}
          />
        ) : null}
      </svg>
      <figcaption>
        <span>{inWords(first.day)}</span>
        <span>Today</span>
      </figcaption>
    </figure>
  );
}
