import Link from 'next/link';
import { SOURCE } from '../rates';
import type { Target } from '../targets';
import styles from './funnel.module.css';

/** What the two parts of the drawing are, and where the outline comes from. */
export function FunnelKey({ target, ahead }: { target: Target; ahead?: string }) {
  return (
    <p className={styles.key}>
      <span data-mark="mine">You</span>
      {ahead ? <span data-mark="ahead">{ahead}</span> : null}
      <span data-mark="usual">
        {target.isOwnRate ? 'One offer, at your own rate' : target.basis}
      </span>
      <Link href="/progress#figures">Where these figures come from</Link>
    </p>
  );
}

/** This week against their own goal. A quiet week is said as it is. */
export function WeekLine({ sent, goal }: { sent: number; goal: number }) {
  const part = Math.min(1, sent / goal);
  return (
    <div className={styles.week} data-testid="funnel-week">
      <span className={styles.weekTitle}>This week</span>
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect className={styles.track} width="100" height="6" />
        <rect className={styles.bar} width={part * 100} height="6" />
      </svg>
      <span>
        {sent === 0
          ? `Nothing sent yet. Your goal is ${goal}.`
          : sent < goal
            ? `${sent} of ${goal} sent`
            : `${sent} sent. Goal of ${goal} reached.`}
      </span>
    </div>
  );
}

/** Where the targets come from and what they cannot say. */
export function SourceNote({ target }: { target: Target }) {
  const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;
  return (
    <section id="figures" className={styles.source} aria-labelledby="figures-title">
      <h2 id="figures-title">Where these figures come from</h2>
      <p>
        {SOURCE.publisher}, a maker of hiring software, counted {SOURCE.sample} from {SOURCE.period}
        , worldwide and not in India alone. It has one figure for technical roles and one for
        business roles. We use the nearer one for your role type.
      </p>
      <p>
        {target.isOwnRate
          ? `Your own applications reach an interview ${percent(target.toInterview)} of the time, so we use that. `
          : `For yours, ${percent(target.toInterview)} of applications reach an interview. `}
        Of people interviewed, {percent(target.toOffer)} reach an offer. Together that is one offer
        in about {target.applied.toLocaleString('en-IN')} applications.
      </p>
      <p>
        These are averages, not promises. They are mostly ordinary applications: nobody has
        published a figure for pitches. The funnel is drawn so that small numbers can be seen, so go
        by the numbers, not the widths.
      </p>
      <p>
        <a href={SOURCE.url} target="_blank" rel="noreferrer">
          {SOURCE.title}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
        . Checked on {SOURCE.checkedOn}.
      </p>
    </section>
  );
}
