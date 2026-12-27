import { Icon } from '@/components/ui';
import { STAGE_LABEL, type TrackerStage } from '../types';
import styles from './outreach.module.css';

const TRACK = ['sent', 'replied', 'interview', 'offer'] as const;

/**
 * How far one application has got, small enough for a row. The current step says so in
 * words and in shape, so nothing rests on colour. An ended application shows only what
 * is known to have happened.
 */
export function StageTrack({ stage, replyCount }: { stage: TrackerStage; replyCount: number }) {
  const isEnded = ['closed', 'not_a_fit', 'withdrawn'].includes(stage);
  const at = isEnded ? -1 : TRACK.indexOf(stage as (typeof TRACK)[number]);
  const isDone = (index: number) =>
    isEnded ? index === 0 || (index === 1 && replyCount > 0) : index < at;
  return (
    <ol className={styles.track} aria-label="Progress">
      {TRACK.map((step, index) => {
        const isNow = index === at;
        return (
          <li
            key={step}
            aria-current={isNow ? 'step' : undefined}
            data-state={isNow ? 'now' : isDone(index) ? 'done' : 'next'}
          >
            {isDone(index) ? <Icon name="check" size="sm" /> : null}
            {isNow ? <span className="visually-hidden">Now: </span> : null}
            {STAGE_LABEL[step]}
            {isDone(index) ? <span className="visually-hidden"> (done)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
