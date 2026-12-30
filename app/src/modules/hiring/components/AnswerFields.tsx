'use client';

import { useId, useState } from 'react';
import { Field, Icon, SelectField, TextAreaField } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { ANSWER_LIMIT } from '../question-rules';
import type { RoleQuestion } from '../questions';
import styles from './answer-fields.module.css';

export type AskedQuestion = RoleQuestion & {
  /** What their own profile says, and where. Worked out on the candidate's own side. */
  suggestion: { answer: string; from: string } | null;
};

/** What is typed so far, and what still has to be answered. Nothing starts filled in. */
export function useAnswers(questions: AskedQuestion[]) {
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [isAsked, setAsked] = useState(false);
  const missing = questions.filter(({ id, isRequired }) => isRequired && !typed[id]?.trim());
  return {
    typed,
    set: (id: number, answer: string) => setTyped((now) => ({ ...now, [id]: answer })),
    isAsked,
    /** Null when all is there. Else the first that is not, and each says so from now on. */
    firstMissing: () => {
      setAsked(true);
      return missing[0] ?? null;
    },
    all: questions.map(({ id }) => ({ questionId: id, answer: typed[id] ?? '' })),
  };
}
export const answerFieldId = (questionId: number) => `answer-${questionId}`;

/**
 * The questions of a role, on the sheet where they apply. Where their own profile already says
 * it, that is offered with where it is from, and goes in only when they press it.
 */
export function AnswerFields({
  questions,
  answers,
  companyName,
}: {
  questions: AskedQuestion[];
  answers: ReturnType<typeof useAnswers>;
  companyName: string;
}) {
  const id = useId();
  return (
    <section className={styles.asks} aria-labelledby={id} data-testid="answer-fields">
      <header>
        <h3 id={id}>{shownName(companyName)} asks</h3>
        <p>People read your answers. No answer turns you away by itself.</p>
      </header>
      {questions.map((question) => (
        <Ask
          key={question.id}
          question={question}
          value={answers.typed[question.id] ?? ''}
          isMissing={answers.isAsked && question.isRequired && !answers.typed[question.id]?.trim()}
          onChange={(answer) => answers.set(question.id, answer)}
        />
      ))}
    </section>
  );
}

function Ask({
  question,
  value,
  isMissing,
  onChange,
}: {
  question: AskedQuestion;
  value: string;
  isMissing: boolean;
  onChange: (answer: string) => void;
}) {
  const { kind, options, suggestion, isRequired } = question;
  const shared = {
    id: answerFieldId(question.id),
    name: `answer-${question.id}`,
    label: isRequired ? question.prompt : `${question.prompt} (optional)`,
    error: isMissing ? 'This one needs an answer.' : null,
    value,
  };
  return (
    <div className={styles.ask}>
      {kind === 'yes_no' ? (
        <fieldset
          id={shared.id}
          tabIndex={-1}
          aria-describedby={isMissing ? `${shared.id}-missing` : undefined}
        >
          <legend>{shared.label}</legend>
          <div className={styles.pair}>
            {(['yes', 'no'] as const).map((each) => (
              <label key={each}>
                <input
                  type="radio"
                  name={shared.name}
                  value={each}
                  checked={value === each}
                  onChange={() => onChange(each)}
                />
                {each === 'yes' ? 'Yes' : 'No'}
              </label>
            ))}
          </div>
          {isMissing ? (
            <p id={`${shared.id}-missing`} role="alert" className={styles.missing}>
              {shared.error}
            </p>
          ) : null}
        </fieldset>
      ) : kind === 'choice' ? (
        <SelectField {...shared} onChange={(event) => onChange(event.target.value)}>
          <option value="">Choose</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </SelectField>
      ) : kind === 'number' ? (
        <Field
          {...shared}
          className={styles.number}
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          onChange={(event) => onChange(event.target.value.replace(/[^\d.]/g, ''))}
        />
      ) : (
        <TextAreaField
          {...shared}
          rows={2}
          maxLength={ANSWER_LIMIT}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {suggestion && value !== suggestion.answer ? (
        <button
          type="button"
          className={styles.suggest}
          data-testid="use-suggestion"
          onClick={() => onChange(suggestion.answer)}
        >
          <Icon name="user" size="sm" />
          <span>
            Use <b>{suggestion.answer === 'yes' ? 'Yes' : suggestion.answer}</b>, from{' '}
            {suggestion.from}
          </span>
        </button>
      ) : null}
    </div>
  );
}
