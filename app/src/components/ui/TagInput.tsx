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
  /** The box takes only what is known, in one spelling, and offers it while somebody types. */
  known?: KnownWords;
}

/** A list of things that have a name, such as places. */
export interface KnownWords {
  /** The one spelling of what was typed. Null: not known. */
  read: (typed: string) => string | null;
  offer: (typed: string) => { name: string; note: string | null }[];
  /** What to say of one that is not known. */
  unknown: (typed: string) => string;
}

/**
 * The values with what is typed among them: words with commas between are several. `left`: what
 * is not known, and so was not taken.
 */
export function takeTyped(
  values: string[],
  typed: string,
  max: number,
  known?: KnownWords,
): { values: string[]; left: string } {
  const all = [...values];
  const left: string[] = [];
  // "London, UK" is one place, and "Pune, Mumbai" two.
  for (const part of known?.read(typed) ? [typed] : typed.split(/[,\n]/)) {
    const words = part.trim().slice(0, 120);
    const value = known ? known.read(words) : words;
    if (value === null && words) left.push(words);
    const isThere = all.some((one) => one.toLowerCase() === value?.toLowerCase());
    if (value && !isThere && all.length < max) all.push(value);
  }
  return { values: all.length === values.length ? values : all, left: left.join(', ') };
}
export const withTyped = (...given: Parameters<typeof takeTyped>): string[] =>
  takeTyped(...given).values;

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
  known,
}: TagInputProps) {
  const id = useId();
  const [own, setOwn] = useState('');
  const [refused, setRefused] = useState('');
  const draft = typed ?? own;
  const setDraft = onTyped ?? setOwn;
  const has = (value: string) =>
    values.some((existing) => existing.toLowerCase() === value.toLowerCase());

  function addDraft() {
    const { values: next, left } = takeTyped(values, draft, max, known);
    if (next !== values) onChange(next);
    setDraft(left);
    setRefused(left);
  }

  const isFull = values.length >= max;
  const isLooking = known !== undefined && draft.trim().length > 1;
  const offered = isFull
    ? []
    : isLooking
      ? known.offer(draft).filter(({ name }) => !has(name))
      : suggestions.flatMap((name) => (has(name) ? [] : [{ name, note: null }]));
  const strange = known ? values.filter((value) => known.read(value) === null) : [];
  // Said until they change what they typed.
  const problem = error ?? (refused && refused === draft ? known?.unknown(refused) : null);
  const said =
    hint ?? (strange[0] ? `We do not know “${strange[0]}”, so it finds no job.` : undefined);
  return (
    <div className={styles.tags}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.addRow}>
        <div className={styles.tagBox} data-invalid={problem ? '' : undefined}>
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
              // A comma can be part of a place: "London, UK".
              if (event.key === 'Enter' || (event.key === ',' && !known)) {
                event.preventDefault();
                addDraft();
              }
            }}
            placeholder={isFull ? `Up to ${max}` : values.length > 0 ? 'Add another' : placeholder}
            disabled={isFull}
            maxLength={120}
            autoComplete="off"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-error` : said ? `${id}-hint` : undefined}
          />
        </div>
        <Button onClick={addDraft} disabled={isFull} aria-label={`Add ${noun}`}>
          Add
        </Button>
      </div>
      {problem ? (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {problem}
        </p>
      ) : said ? (
        <p id={`${id}-hint`} className={styles.hint}>
          {said}
        </p>
      ) : null}
      {offered.length > 0 ? (
        <div className={styles.offered}>
          {offered.map(({ name, note }) => (
            <button
              key={name}
              type="button"
              aria-label={`Add ${name}${note ? `, ${note}` : ''}`}
              onClick={() => {
                onChange([...values, name]);
                if (isLooking) setDraft('');
              }}
            >
              <Icon name="plus" size="sm" />
              {name}
              {note ? <small>{note}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
