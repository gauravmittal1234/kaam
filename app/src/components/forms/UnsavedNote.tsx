'use client';

import type { ReactNode } from 'react';
import { Button, Icon, useToast } from '@/components/ui';
import styles from './forms.module.css';

/** In an editor that opened with words from an earlier visit. */
export function UnsavedBack({ when }: { when: string }) {
  return (
    <p className={styles.unsaved} role="status" data-testid="unsaved-back">
      <Icon name="clock" size="sm" />
      <span>
        These are your changes from {when}, not saved yet. They are kept in this browser only.
      </span>
    </p>
  );
}

/**
 * Words from an earlier visit that are not in the editor: a newer version was saved since, or it
 * can no longer be changed. The person says what becomes of them.
 */
export function UnsavedNote({
  when,
  what,
  text,
  isOlder,
  onOpen,
  onDrop,
}: {
  when: string;
  /** "the email", as in "your changes to the email". */
  what: string;
  text: string;
  isOlder: boolean;
  /** Null: it cannot be changed now. */
  onOpen: (() => void) | null;
  onDrop: () => void;
}) {
  const toast = useToast();
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast('Copied.'),
      () => toast('Your browser did not allow copying.'),
    );
  return (
    <div className={styles.unsaved} role="status" data-testid="unsaved-note">
      <Icon name="clock" size="sm" />
      <div>
        <p>
          Your changes to {what} from {when} are not saved.
          {isOlder && onOpen ? ' A newer version was saved since, and that is the one here.' : ''}
        </p>
        <div>
          <Button size="sm" onClick={onOpen ?? copy}>
            {onOpen ? 'Open my changes' : 'Copy my changes'}
          </Button>
          <Button size="sm" variant="ghost" onClick={onDrop}>
            Drop them
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The line under a box to write in, or, when words from before are back in it, that they are. */
export function BackAgain({
  when,
  onDrop,
  children,
}: {
  when: string | null;
  onDrop: () => void;
  children?: ReactNode;
}) {
  if (!when) return children;
  return (
    <span className={styles.backAgain} role="status" data-testid="unsaved-back">
      These are your words from {when}, not sent.
      <Button size="sm" variant="ghost" onClick={onDrop}>
        Drop them
      </Button>
    </span>
  );
}
