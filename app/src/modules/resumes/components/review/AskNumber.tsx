'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui';
import { blankProblem, sentenceOf, type Values } from '../../review/change';
import { familyOf } from '../../review/family';
import { missingNumber } from '../../review/measures';
import styles from './review.module.css';
import { Sentence } from './Sentence';

/**
 * The resume review's question about a missing number, for a line on any screen. It shows
 * nothing when the line has a number or we cannot tell which one it needs. No figure is ever
 * suggested: the blank starts empty.
 */
export function AskNumber({
  text,
  jobTitle,
  onUse,
}: {
  text: string;
  jobTitle: string | null;
  onUse: (text: string) => void;
}) {
  const problemId = useId();
  const [isOpen, setOpen] = useState(false);
  const [chosen, setChosen] = useState(0);
  const [values, setValues] = useState<Values>({});
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const missing = missingNumber(text, jobTitle ? familyOf(jobTitle) : null);
  const option = missing?.options[chosen] ?? missing?.options[0];
  if (!missing || !option) return null;
  if (!isOpen) {
    return (
      <button type="button" className={styles.link} onClick={() => setOpen(true)}>
        {missing.title} Add it if you know
      </button>
    );
  }
  return (
    <form
      className={styles.new}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = blankProblem(option, values);
        setProblem(wrong);
        if (wrong) return;
        setOpen(false);
        onUse(sentenceOf(option.parts ?? [], values));
      }}
    >
      {missing.options.length > 1 ? (
        <div className={styles.askWays} role="group" aria-label={missing.title}>
          {missing.options.map((it, index) => (
            <Button
              key={it.id}
              size="sm"
              variant={it === option ? 'quiet' : 'ghost'}
              aria-pressed={it === option}
              onClick={() => {
                setChosen(index);
                setProblem(null);
              }}
            >
              {it.label}
            </Button>
          ))}
        </div>
      ) : null}
      <Sentence
        parts={option.parts ?? []}
        values={values}
        problem={problem?.id ?? null}
        problemId={problemId}
        onChange={(id, value) => {
          setValues({ ...values, [id]: value });
          setProblem(null);
        }}
      />
      {problem ? (
        <p id={problemId} role="alert" className={styles.askProblem}>
          {problem.text}
        </p>
      ) : null}
      <div className={styles.askWays}>
        <Button type="submit" size="sm">
          Use this line
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          I do not know it
        </Button>
      </div>
    </form>
  );
}
