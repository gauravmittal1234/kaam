import Link from 'next/link';
import { Icon } from '@/components/ui';
import styles from './ready-strip.module.css';

/** On Home: one row that opens "Ready to apply", with what waits there. */
export function ReadyStrip({ ready, needsYou }: { ready: number; needsYou: number }) {
  const says =
    needsYou > 0
      ? `${needsYou} ${needsYou === 1 ? 'needs' : 'need'} you`
      : ready > 0
        ? `${ready} ready to send`
        : 'A resume for each job, sent after you approve';
  return (
    <Link href="/ready" className={styles.strip} data-edge data-testid="home-ready">
      <span className={styles.icon}>
        <Icon name="send" />
      </span>
      <span className={styles.words}>
        <b>Ready to apply</b>
        <small data-needs={needsYou > 0 || undefined}>{says}</small>
      </span>
      <Icon name="next" size="sm" />
    </Link>
  );
}
