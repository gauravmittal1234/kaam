'use client';

import { useRef } from 'react';
import { Button, TextAreaField } from '@/components/ui';
import { LONGEST_ADDED } from '../showcase';
import styles from './web-editor.module.css';

/**
 * One question to someone whose resume has no figure. What they type becomes a line of that job on
 * their page. Nothing is suggested, so that every word and number there is their own.
 */
export function FigureQuestion({
  name,
  line,
  value,
  onChange,
  onClose,
}: {
  /** The job or project it is about. */
  name: string;
  /** The line of it that "it" stands for, as it is on their resume. */
  line: string | null;
  value: string;
  onChange: (text: string) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  return (
    <section ref={box} data-testid="figure-question">
      <p className={styles.small}>{name}</p>
      {line ? <blockquote className={styles.quote}>{`\u201c${line}\u201d`}</blockquote> : null}
      <TextAreaField
        label="How many people used it, or how much time did it save?"
        name="added-line"
        className={styles.oneLine}
        // It grows with what is typed. A browser that cannot do that gives a second line.
        rows={value.length > 40 ? 2 : 1}
        maxLength={LONGEST_ADDED}
        value={value}
        hint="Your line goes on your page, word for word."
        // It is one line of a job, however it was pasted.
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
        }}
        onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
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
