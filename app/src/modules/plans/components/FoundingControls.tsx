'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ActionResult } from '@/app/actions/as-candidate';
import { Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import styles from './founding.module.css';

type FoundingAction = (mayBeNamed: unknown) => Promise<ActionResult>;

/** The name is a choice of its own: never ticked for them, and the offer is the same without it. */
export function TakeOffer({ accept }: { accept: FoundingAction }) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, run } = useRun();
  const [mayBeNamed, setMayBeNamed] = useState(false);
  return (
    <form
      className={styles.take}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => accept(mayBeNamed),
          () => {
            toast('The founding offer is on for your team.');
            router.push('/hiring/plans');
            router.refresh();
          },
        );
      }}
    >
      <label className={styles.name}>
        <input
          type="checkbox"
          checked={mayBeNamed}
          onChange={(event) => setMayBeNamed(event.target.checked)}
        />
        <span>
          Rolish may name our company as one that hires here
          <small>Only if you want. You get the same without it, and can take it back.</small>
        </span>
      </label>
      <Problem error={error} />
      <Button type="submit" variant="primary" busy={pending}>
        We will answer everyone. Start free
      </Button>
    </form>
  );
}

export function NamingChoice({ mayBeNamed, set }: { mayBeNamed: boolean; set: FoundingAction }) {
  const { pending, error, run } = useRun();
  return (
    <div className={styles.naming}>
      <p>
        {mayBeNamed
          ? 'Rolish may name your company as one that hires here.'
          : 'Rolish does not name your company.'}
      </p>
      <Button size="sm" busy={pending} onClick={() => run(() => set(!mayBeNamed))}>
        {mayBeNamed ? 'Take that back' : 'Allow it'}
      </Button>
      <Problem error={error} />
    </div>
  );
}
