'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icon } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import styles from './OtherSideNote.module.css';

/**
 * One email is on one side. Somebody who chose the other side, or opened a page of it, lands at
 * home here and is told why, and what to do.
 */
export const OTHER_SIDE: Record<AccountKind, string> = {
  hiring: 'This email is for hiring. To look for a job, sign out and use another email.',
  candidate: 'This email is for your job search. To hire, sign out and use your work email.',
};

export function OtherSideNote({ kind }: { kind: AccountKind }) {
  const query = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  if (query.get('side') !== 'other') return null;
  return (
    <div className={styles.note} role="status" data-testid="other-side">
      <Icon name="info" />
      <p>{OTHER_SIDE[kind]}</p>
      <button type="button" onClick={() => router.replace(pathname, { scroll: false })}>
        <Icon name="x" size="sm" />
        <span className="visually-hidden">Close</span>
      </button>
    </div>
  );
}
