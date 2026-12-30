'use client';

import { useId, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Fold.module.css';

/**
 * A card that is not what the page is for. With room it is an ordinary card. On a phone only its
 * title shows until it is pressed, so the page is a short list of what else there is to know.
 * What is inside is a `Card` whose first part is its `CardHeader`.
 */
export function Fold({
  title,
  hint,
  children,
}: {
  title: string;
  /** The answer in a few words, beside the title while it is folded. */
  hint?: string;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.fold} data-open={isOpen || undefined}>
      <button
        type="button"
        className={styles.press}
        aria-expanded={isOpen}
        aria-controls={id}
        aria-label={`${title}${hint && !isOpen ? `, ${hint}` : ''}: ${isOpen ? 'close' : 'open'}`}
        onClick={() => setOpen(!isOpen)}
      >
        {hint && !isOpen ? <span>{hint}</span> : null}
        <Icon name="down" />
      </button>
      <div id={id} className={styles.inside}>
        {children}
      </div>
    </div>
  );
}
