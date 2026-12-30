import type { GrowthWeek, LoopCount } from '../stats';
import styles from './growth-loops.module.css';

const LOOPS: {
  title: string;
  /** What to do when a step is where people stop. */
  help: string;
  steps: [key: LoopCount, label: string][];
}[] = [
  {
    title: 'A pitch brings the company',
    help: 'Opened counts each time a team opens the page of a pitch.',
    steps: [
      ['pitchPages', 'Pitch pages opened'],
      ['companiesJoined', 'Companies that joined from one'],
    ],
  },
  {
    title: 'A role brings job seekers',
    help: 'Opened is one for each browser and role. Roles that send people to another site have no applied count.',
    steps: [
      ['rolesShared', 'Roles shared'],
      ['shareOpened', 'Shared links opened'],
      ['shareCame', 'People who signed in'],
      ['shareApplied', 'Applied to the role'],
    ],
  },
  {
    title: 'A friend brings a friend',
    help: 'Joined counts only people who are new to Rolish.',
    steps: [
      ['invitesOpened', 'Invites opened'],
      ['friendsJoined', 'Friends who joined'],
      ['firstPitches', 'Sent a first pitch'],
    ],
  },
  {
    title: 'The no that helps',
    help: 'Showing counts in the week the person decided, while it still shows.',
    steps: [
      ['vouches', 'Vouches written'],
      ['vouchesShown', 'Showing to other teams'],
    ],
  },
];

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekOf = (start: string) => day.format(new Date(`${start}T00:00:00Z`));
const count = (n: number) => n.toLocaleString('en-IN');
const HEIGHT = 32;

/** Each loop as its steps, one under the other: where the bars get small is where people stop. */
export function GrowthLoops({ weeks }: { weeks: GrowthWeek[] }) {
  const oldestFirst = [...weeks].reverse();
  const last = weeks[1];
  return (
    <div className={styles.loops}>
      {LOOPS.map(({ title, help, steps }) => {
        // One scale for a loop, so that its steps can be compared.
        const most = Math.max(1, ...weeks.flatMap((week) => steps.map(([key]) => week[key])));
        return (
          <section key={title} className={styles.loop} data-testid="growth-loop">
            <header>
              <h2>{title}</h2>
              <p>{help}</p>
            </header>
            <table>
              <thead>
                <tr>
                  <th scope="col">Step</th>
                  <th scope="col">
                    <span className={styles.weeks}>
                      <span>{oldestFirst[0] ? weekOf(oldestFirst[0].start) : ''}</span>
                      <span>Now</span>
                    </span>
                  </th>
                  <th scope="col">This week</th>
                  <th scope="col">Last week</th>
                  <th scope="col">{weeks.length} weeks</th>
                </tr>
              </thead>
              <tbody>
                {steps.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>
                      <svg
                        viewBox={`0 0 ${weeks.length * 20} ${HEIGHT}`}
                        role="img"
                        aria-label={oldestFirst
                          .map((week) => `${weekOf(week.start)}: ${count(week[key])}`)
                          .join(', ')}
                      >
                        {oldestFirst.map((week, index) => {
                          const height = week[key]
                            ? Math.max(4, Math.round((week[key] / most) * HEIGHT))
                            : 2;
                          return (
                            <rect
                              key={week.start}
                              x={index * 20}
                              y={HEIGHT - height}
                              width="16"
                              height={height}
                              rx="2"
                              data-now={index === oldestFirst.length - 1 || undefined}
                              data-none={week[key] === 0 || undefined}
                            >
                              <title>{`Week of ${weekOf(week.start)}: ${count(week[key])}`}</title>
                            </rect>
                          );
                        })}
                      </svg>
                    </td>
                    <td data-label="This week">
                      <b>{count(weeks[0]?.[key] ?? 0)}</b>
                    </td>
                    <td data-label="Last week">{count(last?.[key] ?? 0)}</td>
                    <td data-label={`${weeks.length} weeks`}>
                      {count(weeks.reduce((sum, week) => sum + week[key], 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
