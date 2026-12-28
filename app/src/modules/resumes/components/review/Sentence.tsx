'use client';

import type { Ref } from 'react';
import type { Values } from '../../review/change';
import { isBlank, type Part } from '../../review/types';
import styles from './review.module.css';

/**
 * A sentence with its blanks in place, so what is typed is read as it will stand on the resume.
 * A blank for a number starts empty and says only what it is for: no figure is ever suggested.
 */
export function Sentence({
  parts,
  values,
  problem,
  problemId,
  firstRef,
  onChange,
}: {
  parts: Part[];
  values: Values;
  /** The blank that is wrong. */
  problem: string | null;
  problemId: string;
  firstRef?: Ref<HTMLInputElement>;
  onChange: (id: string, value: string) => void;
}) {
  const first = parts.find(isBlank);
  /** What belongs to the blank before it stays on its line: "[ ]%", "[ ],". */
  const stuckTo = (index: number) => {
    const next = parts[index + 1];
    return typeof next === 'string' ? (/^\S+/.exec(next)?.[0] ?? '') : '';
  };
  return (
    <p className={styles.sentence} data-testid="review-sentence">
      {parts.map((part, index) => {
        if (typeof part === 'string') {
          const before = parts[index - 1];
          const isStuck = before !== undefined && typeof before !== 'string' && isBlank(before);
          const text = isStuck ? part.slice(stuckTo(index - 1).length) : part;
          return <span key={index}>{text.replace(/₹$/, '')}</span>;
        }
        if (!isBlank(part)) {
          return <span key={index}>{values[part.of]?.trim() === '1' ? part.one : part.many}</span>;
        }
        const value = values[part.id] ?? '';
        const isNumber = part.kind === 'number';
        const before = parts[index - 1];
        return (
          <span key={part.id} className={styles.blank}>
            {typeof before === 'string' && before.endsWith('₹') ? '₹' : null}
            <input
              ref={part === first ? firstRef : undefined}
              type="text"
              name={`blank-${part.id}`}
              className={isNumber ? styles.number : styles.words}
              aria-label={part.label}
              aria-invalid={problem === part.id || undefined}
              aria-describedby={problem === part.id ? problemId : undefined}
              inputMode={isNumber ? 'decimal' : 'text'}
              autoComplete="off"
              autoCapitalize={index === 0 ? 'sentences' : 'none'}
              maxLength={isNumber ? 12 : 80}
              placeholder={isNumber ? undefined : part.label}
              // As wide as what is in it.
              size={Math.max(isNumber ? 3 : part.label.length, value.length)}
              value={value}
              onChange={(event) => onChange(part.id, event.target.value)}
            />
            {stuckTo(index)}
          </span>
        );
      })}
    </p>
  );
}
