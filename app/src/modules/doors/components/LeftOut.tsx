import Link from 'next/link';
import { Icon } from '@/components/ui';
import styles from './doors.module.css';

/** Sentences with nothing behind them are never carried on to another place. */
export function LeftOut({ pitchId, count }: { pitchId: number; count: number }) {
  if (count === 0) return null;
  return (
    <p className={styles.left} data-testid="doors-left-out">
      <Icon name="shield" size="sm" />
      <span>
        {count === 1
          ? '1 sentence of your pitch is not backed yet, so it is not used here.'
          : `${count} sentences of your pitch are not backed yet, so they are not used here.`}
      </span>
      <Link href={`/pitches/${pitchId}`}>Look at {count === 1 ? 'it' : 'them'}</Link>
    </p>
  );
}
