'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { deleteAllConnectionsAction, sortRoleGroupsWithAiAction } from '@/app/actions/network';
import { reach } from '@/components/forms';
import { Button } from '@/components/ui';
import styles from './network.module.css';

/** Remove every connection the candidate uploaded. Asked twice; it cannot be undone. */
export function DeleteAllConnections({ total }: { total: number }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const remove = () =>
    startTransition(async () => {
      const result = await reach(deleteAllConnectionsAction);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAsking(false);
      router.refresh();
    });
  return (
    <div className={styles.row}>
      {asking ? (
        <>
          <span className={styles.small}>
            Delete all {total.toLocaleString('en-IN')} connections from Rolish for good? This cannot
            be undone.
          </span>
          <Button size="sm" variant="danger" busy={pending} onClick={remove}>
            Yes, delete all
          </Button>
          <Button size="sm" onClick={() => setAsking(false)}>
            Keep them
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className={`${styles.danger} ${styles.flush}`}
          onClick={() => setAsking(true)}
        >
          Delete all connections
        </Button>
      )}
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
    </div>
  );
}

/** The optional AI sort of job titles. Titles only are sent: no names, addresses or companies. */
export function AiSortButton() {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const sort = () =>
    startTransition(async () => {
      setNote(null);
      const result = await reach(sortRoleGroupsWithAiAction);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setNote(
        result.sorted === 0
          ? 'Nothing more could be sorted.'
          : `${result.sorted} ${result.sorted === 1 ? 'connection was' : 'connections were'} sorted. Reload to see them; you can correct any of them.`,
      );
      router.refresh();
    });
  return (
    <div className={styles.row}>
      <Button size="sm" busy={pending} onClick={sort} data-testid="ai-sort">
        Sort the rest with AI
      </Button>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
      <p role="status" className={styles.small} hidden={!note}>
        {note}
      </p>
    </div>
  );
}
