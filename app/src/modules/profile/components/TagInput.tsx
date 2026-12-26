'use client';

import { useId, useState } from 'react';
import { Button, Field, Icon } from '@/components/ui';
import styles from './profile.module.css';

export interface TagInputProps {
  label: string;
  /** Used in button names, e.g. "role" gives "Remove role Product Manager". */
  noun: string;
  values: string[];
  onChange: (values: string[]) => void;
  max: number;
  placeholder?: string;
  suggestions?: readonly string[];
  hint?: string;
  error?: string | null;
}

/** A short list of free-text values: type one, press Enter or Add; remove with its ×. */
export function TagInput({
  label,
  noun,
  values,
  onChange,
  max,
  placeholder,
  suggestions,
  hint,
  error,
}: TagInputProps) {
  const listId = useId();
  const [draft, setDraft] = useState('');

  function add() {
    const value = draft.replace(/,+$/, '').trim().slice(0, 120);
    if (!value) return;
    if (!values.some((existing) => existing.toLowerCase() === value.toLowerCase())) {
      onChange([...values, value]);
    }
    setDraft('');
  }

  const full = values.length >= max;
  return (
    <div className={styles.stack}>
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
      <div className={styles.addRow}>
        <Field
          label={label}
          name={`add-${noun}`}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault();
              add();
            }
          }}
          placeholder={full ? `Up to ${max}` : placeholder}
          disabled={full}
          maxLength={120}
          autoComplete="off"
          list={suggestions ? listId : undefined}
          hint={hint}
          error={error}
        />
        <Button variant="quiet" onClick={add} disabled={full} aria-label={`Add ${noun}`}>
          Add
        </Button>
      </div>
      {suggestions ? (
        <datalist id={listId}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
}
