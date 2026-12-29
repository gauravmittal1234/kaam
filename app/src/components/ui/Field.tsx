'use client';

import {
  useId,
  type FieldsetHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { useFieldProblem } from './field-problem';
import { useLimit } from './limit';
import styles from './Field.module.css';

interface Common {
  label: string;
  /** Help shown under the control. */
  hint?: ReactNode;
  /** A problem with what was entered. Announced to screen readers. */
  error?: string | null;
  /** What to say when a required answer is missing: "Name the role." */
  missing?: string;
  /** Keep the label for screen readers only, e.g. inside a labelled group. */
  hideLabel?: boolean;
}

interface Limited {
  /** What was left out of a paste. Said at once. */
  cut?: string | null;
  /** How many characters there is still room for, near the end. */
  left?: string | null;
}

interface Wiring {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

function Shell({
  label,
  hint,
  error: given,
  missing,
  hideLabel,
  id,
  className,
  cut,
  left,
  children,
}: Common &
  Limited & { id?: string; className?: string; children: (wiring: Wiring) => ReactNode }) {
  const generated = useId();
  const { problem, watch } = useFieldProblem(missing);
  const error = given || problem;
  const controlId = id ?? `f${generated}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const leftId = left ? `${controlId}-left` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')} {...watch}>
      <label htmlFor={controlId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      {children({
        id: controlId,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [errorId, leftId, hintId].filter(Boolean).join(' ') || undefined,
      })}
      {error ? (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      {cut || left ? (
        <div className={styles.limit}>
          {cut ? <p role="alert">{cut}</p> : null}
          {left ? <span id={leftId}>{left}</span> : null}
        </div>
      ) : null}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement>, Common {
  name: string;
  /** A unit inside the box, such as "₹" before a sum or "lakh" after it. */
  before?: string;
  after?: string;
}

/** A labelled text input with an optional hint and error. */
export function Field({
  label,
  hint,
  error,
  missing,
  hideLabel,
  id,
  className,
  before,
  after,
  ...rest
}: FieldProps) {
  return (
    <Shell {...{ label, hint, error, missing, hideLabel, id, className }}>
      {(wiring) => {
        const input = <input {...rest} {...wiring} className={styles.input} />;
        if (!before && !after) return input;
        return (
          <span className={styles.withUnit}>
            {before ? <span aria-hidden="true">{before}</span> : null}
            {input}
            {after ? <span aria-hidden="true">{after}</span> : null}
          </span>
        );
      }}
    </Shell>
  );
}

export interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, Common {
  name: string;
}

/** A labelled multi-line input. It grows with its content, and says so when it is full. */
export function TextAreaField({
  label,
  hint,
  error,
  missing,
  hideLabel,
  id,
  className,
  ...rest
}: TextAreaFieldProps) {
  const { value, defaultValue, onPaste, onInput } = rest;
  const { watch, cut, left } = useLimit(
    rest.maxLength,
    value === undefined ? undefined : String(value ?? ''),
    String(defaultValue ?? ''),
  );
  return (
    <Shell {...{ label, hint, error, missing, hideLabel, id, className, cut, left }}>
      {(wiring) => (
        <textarea
          {...rest}
          {...wiring}
          onPaste={(event) => {
            watch.onPaste?.(event);
            onPaste?.(event);
          }}
          onInput={(event) => {
            watch.onInput?.(event);
            onInput?.(event);
          }}
          className={styles.input}
        />
      )}
    </Shell>
  );
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement>, Common {
  name: string;
  children: ReactNode;
}

/** A labelled drop-down. */
export function SelectField({
  label,
  hint,
  error,
  missing,
  hideLabel,
  id,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  return (
    <Shell {...{ label, hint, error, missing, hideLabel, id, className }}>
      {(wiring) => (
        <select {...rest} {...wiring} className={styles.input}>
          {children}
        </select>
      )}
    </Shell>
  );
}

/** Choices or ticks that belong together. Says under them what is still to be chosen. */
export function Fieldset({
  missing,
  children,
  ...rest
}: FieldsetHTMLAttributes<HTMLFieldSetElement> & { missing?: string }) {
  const id = useId();
  const { problem, watch } = useFieldProblem(missing);
  return (
    <fieldset {...rest} {...watch} aria-describedby={problem ? id : undefined}>
      {children}
      {problem ? (
        <p id={id} role="alert" className={styles.error}>
          {problem}
        </p>
      ) : null}
    </fieldset>
  );
}
