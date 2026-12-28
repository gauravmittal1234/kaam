'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useFieldProblem } from '@/components/ui';
import styles from './code.module.css';

const LENGTH = 8;
/** Long enough to see the last figure land, and to press the button oneself. */
const SEND_AFTER_MS = 700;

/**
 * The emailed code: eight cells in two groups, as the email writes it. Under them is one plain
 * field, so pasting, filling in from the phone and a screen reader work as in any field.
 */
export function CodeField({
  hint,
  error: given,
  sendsItself,
}: {
  hint?: string;
  error?: string | null;
  /** Sends its form once the last figure is in. Never where the form deletes something. */
  sendsItself?: boolean;
}) {
  const id = useId();
  const { problem, watch } = useFieldProblem('Enter the code from the email.');
  const error = given || problem;
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const isWhole = value.length === LENGTH;

  useEffect(() => {
    const form = input.current?.form;
    if (!sendsItself || !isWhole || !form) return;
    const timer = setTimeout(() => form.requestSubmit(), SEND_AFTER_MS);
    const stop = () => clearTimeout(timer);
    form.addEventListener('submit', stop, { once: true });
    return () => {
      stop();
      form.removeEventListener('submit', stop);
    };
  }, [sendsItself, isWhole]);

  const described = [error ? `${id}e` : '', hint ? `${id}h` : ''].filter(Boolean).join(' ');
  return (
    <div className={styles.field} {...watch}>
      <label htmlFor={id}>Code</label>
      <div className={styles.box} data-invalid={error ? '' : undefined}>
        <input
          ref={input}
          id={id}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          value={value}
          onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, LENGTH))}
          // The cells show the end of what is typed, so that is where typing goes on.
          onSelect={(event) => {
            const field = event.currentTarget;
            const end = field.value.length;
            if (field.selectionStart === field.selectionEnd && field.selectionEnd !== end)
              field.setSelectionRange(end, end);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          required
          autoFocus
          data-autofocus
        />
        <span className={styles.cells} aria-hidden="true">
          {Array.from({ length: LENGTH }, (_, index) => (
            <i
              key={index}
              data-filled={index < value.length || undefined}
              data-next={index === Math.min(value.length, LENGTH - 1) || undefined}
            >
              {value[index]}
            </i>
          ))}
        </span>
      </div>
      {error ? (
        <p id={`${id}e`} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}h`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
