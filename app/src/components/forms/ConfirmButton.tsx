'use client';

import { useState, type ReactNode } from 'react';
import { Button, type ButtonProps } from '@/components/ui';
import styles from './panel.module.css';
import { Problem, useRun, type ActionOutcome } from './use-run';

/** A button that says what will happen and asks once more before doing it. */
export function ConfirmButton({
  label,
  question,
  confirmLabel,
  keepLabel = 'Go back',
  action,
  variant = 'quiet',
}: {
  label: ReactNode;
  question: ReactNode;
  confirmLabel: string;
  keepLabel?: string;
  action: () => Promise<ActionOutcome>;
  variant?: ButtonProps['variant'];
}) {
  const [isAsking, setIsAsking] = useState(false);
  const { pending, error, run } = useRun();
  if (!isAsking) {
    return (
      <Button size="sm" variant={variant} onClick={() => setIsAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div className={styles.confirm} role="group" aria-label={confirmLabel}>
      <div>{question}</div>
      <Problem error={error} />
      <div className={styles.row}>
        <Button
          size="sm"
          variant="primary"
          busy={pending}
          onClick={() => run(action, () => setIsAsking(false))}
        >
          {confirmLabel}
        </Button>
        <Button size="sm" variant="quiet" autoFocus onClick={() => setIsAsking(false)}>
          {keepLabel}
        </Button>
      </div>
    </div>
  );
}
