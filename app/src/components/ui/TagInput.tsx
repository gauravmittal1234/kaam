'use client';

import { useId, useState } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import styles from './TagInput.module.css';

export interface TagInputProps {
  label: string;
  /** Used in button names, e.g. "role" gives "Remove role Product Manager". */
  noun: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  placeholder?: string;
  /** Common answers, offered as chips until they are chosen. */
  suggestions?: readonly string[];
  hint?: string;
  error?: string | null;
  /**
   * What stands in the box and was not added yet. A form that keeps it here can take it along
   * when it is sent: see `withTyped`.
   */
  typed?: string;
  onTyped?: (typed: string) => void;
}

/** The values with what is typed among them: words with commas between are several. */
export function withTyped(values: string[], typed: string, max: number): string[] {
  const all = [...values];
  for (const part of typed.split(/[,\n]/)) {
    const value = part.trim().slice(0, 120);
    const isThere = all.some((one) => one.toLowerCase() === value.toLowerCase());
    if (value && !isThere && all.length < max) all.push(value);
  }
  return all.length === values.length ? values : all;
}

/** A short list of free-text values in one box: type one, press Enter or Add; remove with its ×. */
export function TagInput({
  label,
  noun,
  values,
  onChange,
  max,
  placeholder,
  suggestions = [],
  hint,
  error,
  typed,
  onTyped,
}: TagInputProps) {
  const id = useId();
  const [own, setOwn] = useState('');
  const draft = typed ?? own;
  const setDraft = onTyped ?? setOwn;
  const has = (value: string) =>
    values.some((existing) => existing.toLowerCase() === value.toLowerCase());

  function addDraft() {
    const next = withTyped(values, draft, max);
    if (next !== values) onChange(next);
    setDraft('');
  }

  const isFull = values.length >= max;
  const offered = isFull ? [] : suggestions.filter((suggestion) => !has(suggestion));
  return (
    <div className={styles.tags}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.addRow}>
        <div className={styles.tagBox} data-invalid={error ? '' : undefined}>
          {values.length > 0 ? (
            <ul className={styles.chips} role="list" aria-label={`Added ${noun}s`}>
              {values.map((value) => (
                <li key={value} className={styles.tag}>
                  <span>{value}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${noun} ${value}`}
                    onClick={() => onChange(values.filter((existing) => existing !== value))}
                  >
                    <Icon name="x" size="sm" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            id={id}
            name={`add-${noun}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault();
                addDraft();
              }
            }}
            placeholder={isFull ? `Up to ${max}` : values.length > 0 ? 'Add another' : placeholder}
            disabled={isFull}
            maxLength={120}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          />
        </div>
        <Button onClick={addDraft} disabled={isFull} aria-label={`Add ${noun}`}>
          Add
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {offered.length > 0 ? (
        <div className={styles.offered}>
          {offered.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              aria-label={`Add ${suggestion}`}
              onClick={() => onChange([...values, suggestion])}
            >
              <Icon name="plus" size="sm" />
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
