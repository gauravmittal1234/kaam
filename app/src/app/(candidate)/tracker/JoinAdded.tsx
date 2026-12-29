'use client';

import { joinApplicationAction } from '@/app/actions/join-application';
import { Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import styles from './tracker.module.css';

/** What they added stands beside an application that looks like the same one: one press joins them. */
export function JoinAdded({
  pitchId,
  interviewIds,
  offerIds,
  application,
}: {
  pitchId: number;
  interviewIds: number[];
  offerIds: number[];
  /** The role applied for. Null: it is the very same company and role. */
  application: string | null;
}) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  return (
    <div className={styles.join} data-testid="join-added">
      <p>
        {application === null ? (
          'You have an application for this job already.'
        ) : (
          <>
            Is this your application for <b>{application}</b>?
          </>
        )}
      </p>
      <Button
        size="sm"
        variant="quiet"
        busy={pending}
        onClick={() =>
          run(
            () => joinApplicationAction({ pitchId, interviewIds, offerIds }),
            () => toast('Joined. Nothing you typed is lost.'),
          )
        }
      >
        {application === null ? 'Join them' : 'Yes, join them'}
      </Button>
      <Problem error={error} />
    </div>
  );
}
