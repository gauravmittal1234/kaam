import Link from 'next/link';
import { Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { Finding } from '../../review/types';
import styles from './review.module.css';

/** The way from the resume to its review: how many things to improve, and the first of them. */
export function ReviewEntry({ open }: { open: Finding[] }) {
  const [first] = open;
  if (!first) return null;
  return (
    <Link href="/resume/review" className={styles.entry} data-testid="review-entry">
      <span className={styles.entryCount}>{open.length}</span>{' '}
      <span className={styles.entryText}>
        <b>{open.length === 1 ? 'thing' : 'things'} to improve</b>
        <span className={phone.wide}>
          {first.quote ? `Start with “${first.quote}”` : `Start here: ${first.title}`}
        </span>
      </span>
      <span className={styles.entryGo}>
        <span>Start the review</span>
        <Icon name="next" size="sm" />
      </span>
    </Link>
  );
}
