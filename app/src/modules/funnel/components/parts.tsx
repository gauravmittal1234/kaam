import { Popover } from '@/components/ui';
import { SOURCE } from '../rates';
import type { Target } from '../targets';
import styles from './funnel.module.css';

/** What the parts of the drawing are, and where the outline comes from. */
export function FunnelKey({ target, ahead }: { target: Target; ahead: string }) {
  return (
    <div className={styles.key}>
      <span data-mark="mine">You</span>
      <span data-mark="ahead">{ahead}</span>
      <span data-mark="usual">
        {target.isOwnRate ? 'One offer, at your own rate' : target.basis}
      </span>
      <Popover label="Where these figures come from">
        <SourceNote target={target} />
      </Popover>
    </div>
  );
}

/** Where the targets come from and what they cannot say. */
function SourceNote({ target }: { target: Target }) {
  const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;
  return (
    <>
      <p>
        {SOURCE.publisher}, a maker of hiring software, counted {SOURCE.sample} from {SOURCE.period}
        , worldwide and not in India alone.
      </p>
      <p>
        {target.isOwnRate
          ? `Your own applications reach an interview ${percent(target.toInterview)} of the time, so we use that. `
          : `For your role type, ${percent(target.toInterview)} of applications reach an interview. `}
        Of people interviewed, {percent(target.toOffer)} reach an offer: one in about{' '}
        {target.applied.toLocaleString('en-IN')} applications.
      </p>
      <p>
        Averages, not promises, and mostly from ordinary applications: nobody has published a figure
        for pitches. The very smallest numbers are drawn a little larger, so that they can be seen.
      </p>
      <p>
        <a className={styles.source} href={SOURCE.url} target="_blank" rel="noreferrer">
          {SOURCE.title}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
        . Checked on {SOURCE.checkedOn}.
      </p>
    </>
  );
}
