'use client';

import { useRef } from 'react';
import { Button, Field } from '@/components/ui';
import { LONGEST_ADDED } from '../showcase';
import styles from './web-editor.module.css';

/**
 * One question to someone whose resume has no figure. What they type becomes a line of that job on
 * their page. Nothing is suggested, so that every word and number there is their own.
 */
export function FigureQuestion({
  name,
  value,
  onChange,
  onClose,
}: {
  /** The job or project it is about. */
  name: string;
  value: string;
  onChange: (text: string) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  return (
    <section ref={box} data-testid="figure-question">
      <p className={styles.small}>{name}</p>
      <Field
        label="How many people used it, or how much time did it save?"
        name="added-line"
        maxLength={LONGEST_ADDED}
        value={value}
        hint="Your line goes on your page, word for word."
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? null : (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            // The keyboard goes on to what follows.
            const next = box.current?.nextElementSibling?.querySelector<HTMLElement>('button');
            onClose();
            next?.focus({ preventScroll: true });
          }}
        >
          Not now
        </Button>
      )}
    </section>
  );
}
