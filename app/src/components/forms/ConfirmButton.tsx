'use client';

import { useState, type ReactNode } from 'react';
import { Button, Dialog, type ButtonProps } from '@/components/ui';
import styles from './forms.module.css';
import { splitQuestion } from './split-question';
import { Problem, useRun, type ActionOutcome } from './use-run';

/** A button that says what will happen and asks once more, in a dialog, before doing it. */
export function ConfirmButton({
  label,
  title,
  question,
  confirmLabel,
  keepLabel = 'Go back',
  action,
  variant = 'quiet',
  size = 'sm',
  isDestructive = false,
  isSheet,
}: {
  label: ReactNode;
  /** The question itself. Left out: the first sentence of `question`, when it asks something. */
  title?: string;
  /** What happens if they say yes. */
  question: ReactNode;
  confirmLabel: string;
  keepLabel?: string;
  action: () => Promise<ActionOutcome>;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  /** It takes something away for good, or tells somebody no: the button that does it is red. */
  isDestructive?: boolean;
  /** The question holds a form: on a phone it is a sheet from the foot. */
  isSheet?: boolean;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const { pending, error, run, setError } = useRun();
  const asked = title === undefined ? splitQuestion(question) : { title, rest: question };
  const close = () => {
    setIsAsking(false);
    setError(null);
  };
  return (
    <>
      <Button
        size={size}
        variant={variant}
        aria-haspopup="dialog"
        onClick={() => setIsAsking(true)}
      >
        {label}
      </Button>
      <Dialog
        isAlert
        isSheet={isSheet}
        size="small"
        title={asked.title ?? (typeof label === 'string' ? `${label}?` : 'Are you sure?')}
        isOpen={isAsking}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button
              variant={isDestructive ? 'danger' : 'primary'}
              busy={pending}
              onClick={() => run(action, close)}
            >
              {confirmLabel}
            </Button>
            {/* The keyboard starts on the way back: Enter by habit changes nothing. */}
            <Button variant="quiet" data-autofocus disabled={pending} onClick={close}>
              {keepLabel}
            </Button>
          </>
        }
      >
        {asked.rest || error ? (
          <div className={styles.asked}>
            {asked.rest ? <div>{asked.rest}</div> : null}
            <Problem error={error} />
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
