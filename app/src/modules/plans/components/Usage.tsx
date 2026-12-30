import { writeDay } from '@/lib/india-time';
import type { Allowance } from '../allowance';
import phone from '@/components/ui/phone.module.css';
import styles from './your-plan.module.css';

/**
 * What is left of each thing, one row for each: how much of the bar is filled is what can still be
 * used. Dark is free this month, indigo comes from a pass, yellow from inviting a friend or being invited.
 */
export function Usage({ allowances }: { allowances: Allowance[] }) {
  const counted = allowances.filter((one) => one.left !== null);
  const hasPass = counted.some((one) => one.passes.length > 0);
  const hasGift = counted.some((one) => one.gifts.left > 0);
  const day = counted[0]?.freeAgainOn;
  return (
    <>
      <ul className={styles.usage}>
        {allowances.map((allowance) => (
          <Row key={allowance.feature.key} allowance={allowance} />
        ))}
      </ul>
      {day ? (
        <p className={styles.again}>
          {hasPass || hasGift ? (
            <span>
              <i data-kind="free" /> Free this month
            </span>
          ) : null}
          {hasPass ? (
            <span>
              <i data-kind="pass" /> From your pass
            </span>
          ) : null}
          {hasGift ? (
            <span>
              <i data-kind="gift" /> From an invite, to use at any time
            </span>
          ) : null}
          <span className={phone.wide}>The free ones start again on {writeDay(day)}.</span>
          <span className={phone.phone}>Free ones start again {writeDay(day)}.</span>
        </p>
      ) : null}
    </>
  );
}

function Row({ allowance }: { allowance: Allowance }) {
  const { feature, left, free, passes, gifts, usedThisMonth } = allowance;
  const passLimit = passes.reduce((sum, pass) => sum + pass.limit, 0);
  const passLeft = passes.reduce((sum, pass) => sum + pass.left, 0);
  // What was given has no last day, so those used long ago are not counted in the whole.
  const all = free.limit + passLimit + gifts.left;
  return (
    <li data-testid={`meter-${feature.key}`} data-low={left === 0 ? '' : undefined}>
      <div className={styles.what}>
        <h3>{feature.label}</h3>
        <p className={left !== null && usedThisMonth === 0 ? phone.wide : undefined}>
          {left === null
            ? 'No limit for you'
            : usedThisMonth === 0
              ? 'None used this month'
              : `${usedThisMonth} used this month`}
        </p>
      </div>
      {left === null ? null : (
        <svg
          className={styles.bar}
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <rect width="100" height="10" />
          <rect width={(100 * free.left) / all} height="10" data-kind="free" />
          <rect
            x={(100 * free.left) / all}
            width={(100 * passLeft) / all}
            height="10"
            data-kind="pass"
          />
          <rect
            x={(100 * (free.left + passLeft)) / all}
            width={(100 * gifts.left) / all}
            height="10"
            data-kind="gift"
          />
        </svg>
      )}
      <p className={styles.left}>
        {left === null ? null : (
          <>
            <b>{left}</b>
            <span> of {all} left</span>
          </>
        )}
      </p>
    </li>
  );
}
