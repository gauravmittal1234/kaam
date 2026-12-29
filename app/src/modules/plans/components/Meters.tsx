import { writeDay } from '@/lib/india-time';
import type { Allowance } from '../allowance';
import { countOf } from '../plans';
import { lastDayOf } from '../words';
import styles from './plans.module.css';

/** More than this many marks cannot be counted by eye: then it is a bar. */
const MOST_MARKS = 40;

/** One mark for each: solid while it is there to use, an outline once it is used. */
function Marks({
  left,
  limit,
  kind,
}: {
  left: number;
  limit: number;
  kind: 'free' | 'pass' | 'gift';
}) {
  if (limit > MOST_MARKS) {
    return (
      <svg className={styles.bar} data-kind={kind} viewBox="0 0 100 8" aria-hidden="true">
        <rect width="100" height="8" rx="4" />
        <rect width={(100 * left) / limit} height="8" rx="4" data-left="" />
      </svg>
    );
  }
  return (
    <span className={styles.marks} data-kind={kind} aria-hidden="true">
      {Array.from({ length: limit }, (_, index) => (
        <i key={index} data-left={index < left ? '' : undefined} />
      ))}
    </span>
  );
}

/** What somebody has now, one row for each thing that is counted. */
export function Meters({ allowances }: { allowances: Allowance[] }) {
  return (
    <ul className={styles.meters}>
      {allowances.map((allowance) => {
        const { feature, left, free, passes, gifts, freeAgainOn } = allowance;
        return (
          <li key={feature.key} data-testid={`meter-${feature.key}`}>
            <p className={styles.left}>
              <b>{left ?? 'No limit'}</b>
              <span>
                {left === null
                  ? `on ${feature.many}`
                  : `${left === 1 ? feature.one : feature.many} left`}
              </span>
            </p>
            {left === null ? (
              <p className={styles.about}>{feature.about}.</p>
            ) : (
              <dl className={styles.sources}>
                <div>
                  <dt>
                    <Marks left={free.left} limit={free.limit} kind="free" />
                  </dt>
                  <dd>
                    {free.left} of {free.limit} free this month. {countOf(feature, free.limit)}{' '}
                    again on {writeDay(freeAgainOn)}.
                  </dd>
                </div>
                {passes.map((pass) => (
                  <div key={pass.passId}>
                    <dt>
                      <Marks left={pass.left} limit={pass.limit} kind="pass" />
                    </dt>
                    <dd>
                      {pass.left} of {pass.limit} from your pass, until the end of {lastDayOf(pass)}
                      .
                    </dd>
                  </div>
                ))}
                {gifts.limit > 0 ? (
                  <div>
                    <dt>
                      <Marks left={gifts.left} limit={gifts.limit} kind="gift" />
                    </dt>
                    <dd>
                      {gifts.left} of {gifts.limit} from inviting a friend, or being invited. Use
                      them at any time.
                    </dd>
                  </div>
                ) : null}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}
