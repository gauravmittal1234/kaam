import Link from 'next/link';
import type { Allowance } from '../allowance';
import { choosePath } from '../plans';
import { A_PASS_ADDS, leftText } from '../words';
import phone from '@/components/ui/phone.module.css';
import styles from './limit.module.css';

/** The mark of everything that a pass adds more of: the same wherever it stands. */
export function PassMark() {
  return <span className={styles.mark}>Pass</span>;
}

/**
 * Beside each thing that is counted: how many are left, and that a pass adds more. Nothing while
 * plans are not open, or where nothing is counted for this person.
 */
export function PassLine({ allowance, back }: { allowance: Allowance; back?: string }) {
  const text = leftText(allowance);
  if (text === null) return null;
  return (
    <p className={styles.line} data-testid="pass-line">
      <PassMark />
      <span>
        {text}{' '}
        <Link className={phone.wide} href={choosePath(allowance.feature.audience, back)}>
          {A_PASS_ADDS}
        </Link>
      </span>
    </p>
  );
}
