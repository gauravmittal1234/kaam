'use client';

import { useId, useState } from 'react';
import { Button, Icon, SelectField, TagInput, TextAreaField } from '@/components/ui';
import {
  KIND_LABEL,
  MAX_OPTIONS,
  MAX_QUESTIONS,
  PROMPT_LIMIT,
  QUESTION_KINDS,
  QUESTION_LIBRARY,
  questionProblem,
  refusedBecause,
  type QuestionInput,
  type QuestionKind,
} from '../question-rules';
import styles from './questions.module.css';

const BLANK: QuestionInput = { kind: 'text', prompt: '', options: [], isRequired: true };

/**
 * Up to five questions that go with the role. What may not be asked is said while it is typed,
 * and again by the server.
 */
export function QuestionsEditor({
  questions,
  onChange,
  isAsked,
}: {
  questions: QuestionInput[];
  onChange: (questions: QuestionInput[]) => void;
  /** Post was pressed: whatever is missing is said now too. */
  isAsked: boolean;
}) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  /** On a phone they are one line until somebody wants them. */
  const [isWanted, setWanted] = useState(false);
  const isFolded = !isWanted && questions.length === 0;
  const isFull = questions.length >= MAX_QUESTIONS;
  const set = (at: number, change: Partial<QuestionInput>) =>
    onChange(questions.map((each, index) => (index === at ? { ...each, ...change } : each)));
  const add = (question: QuestionInput) => {
    const at = questions.length;
    onChange([...questions, { ...question }]);
    if (question.prompt === '') {
      requestAnimationFrame(() => document.getElementById(`${id}-${at}`)?.focus());
    }
  };
  const unused = QUESTION_LIBRARY.filter(
    ({ prompt }) => !questions.some((question) => question.prompt === prompt),
  );
  return (
    <div className={styles.editor} data-folded={isFolded || undefined} data-testid="role-questions">
      <header>
        <h3>
          Questions <span>{questions.length === 0 ? 'Optional' : `${questions.length} of 5`}</span>
        </h3>
        <p>
          Candidates answer them as they apply. You read the answers and can filter by them. No
          answer ever turns anybody away by itself.
        </p>
      </header>
      {isFolded ? (
        <div className={styles.unfold}>
          <Button
            size="sm"
            onClick={() => {
              setWanted(true);
              requestAnimationFrame(() => document.getElementById(`${id}-own`)?.focus());
            }}
          >
            <Icon name="plus" size="sm" />
            Add questions
          </Button>
        </div>
      ) : null}
      {questions.length > 0 ? (
        <ol className={styles.list}>
          {questions.map((question, index) => (
            <Row
              // By place: the words change while they are typed.
              key={index}
              id={`${id}-${index}`}
              number={index + 1}
              question={question}
              isAsked={isAsked}
              onChange={(change) => set(index, change)}
              onUp={
                index === 0
                  ? undefined
                  : () => {
                      const next = [...questions];
                      const [moved] = next.splice(index, 1);
                      if (moved) next.splice(index - 1, 0, moved);
                      onChange(next);
                    }
              }
              onRemove={() => onChange(questions.filter((_, at) => at !== index))}
            />
          ))}
        </ol>
      ) : null}
      {isFull ? (
        <p className={styles.full}>That is all five. Few questions get better answers.</p>
      ) : (
        <div className={styles.add}>
          <Button id={`${id}-own`} size="sm" onClick={() => add(BLANK)}>
            <Icon name="plus" size="sm" />
            Write your own
          </Button>
          {unused.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={isOpen}
              aria-controls={`${id}-library`}
              onClick={() => setOpen(!isOpen)}
            >
              <Icon name="idea" size="sm" />
              {isOpen ? 'Hide good ones' : 'Pick from good ones'}
            </Button>
          ) : null}
        </div>
      )}
      {isOpen && !isFull && unused.length > 0 ? (
        <ul id={`${id}-library`} className={styles.library} aria-label="Good questions">
          {unused.map(({ why, ...question }) => (
            <li key={question.prompt}>
              <button type="button" onClick={() => add(question)}>
                <span>
                  <b>{question.prompt}</b>
                  <span>
                    {KIND_LABEL[question.kind]}. {why}
                  </span>
                </span>
                <Icon name="plus" size="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Row({
  id,
  number,
  question,
  isAsked,
  onChange,
  onUp,
  onRemove,
}: {
  id: string;
  number: number;
  question: QuestionInput;
  isAsked: boolean;
  onChange: (change: Partial<QuestionInput>) => void;
  onUp?: () => void;
  onRemove: () => void;
}) {
  const { kind, prompt, options, isRequired } = question;
  // What may not be asked is said at once. What is only unfinished waits until they post.
  const refused = refusedBecause(prompt, kind === 'choice' ? options : []);
  const problem = refused ?? (isAsked ? questionProblem(question) : null);
  const isAboutChoices = problem !== null && /choice/i.test(problem);
  return (
    <li data-testid="role-question">
      <span className={styles.number} aria-hidden="true">
        {number}
      </span>
      <div className={styles.fields}>
        <TextAreaField
          id={id}
          label={`Question ${number}`}
          hideLabel
          name={`question-${number}`}
          rows={1}
          maxLength={PROMPT_LIMIT}
          placeholder="Ask about the work, in one sentence"
          value={prompt}
          error={isAboutChoices ? null : problem}
          onChange={(event) => onChange({ prompt: event.target.value.replace(/\s*\n\s*/g, ' ') })}
        />
        {kind === 'choice' ? (
          <TagInput
            label="Choices"
            noun="choice"
            values={options}
            onChange={(values) => onChange({ options: values })}
            max={MAX_OPTIONS}
            placeholder="Type a choice, then Enter"
            error={isAboutChoices ? problem : undefined}
          />
        ) : null}
        <div className={styles.how}>
          <SelectField
            label={`How question ${number} is answered`}
            hideLabel
            name={`question-kind-${number}`}
            value={kind}
            onChange={(event) => onChange({ kind: event.target.value as QuestionKind })}
          >
            {QUESTION_KINDS.map((each) => (
              <option key={each} value={each}>
                {KIND_LABEL[each]}
              </option>
            ))}
          </SelectField>
          <label className={styles.must}>
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(event) => onChange({ isRequired: event.target.checked })}
            />
            Must be answered
          </label>
          <span className={styles.tools}>
            {onUp ? (
              <button type="button" aria-label={`Move question ${number} up`} onClick={onUp}>
                <Icon name="down" size="sm" />
              </button>
            ) : null}
            <button
              type="button"
              data-remove=""
              aria-label={`Remove question ${number}`}
              onClick={onRemove}
            >
              <Icon name="trash" size="sm" />
            </button>
          </span>
        </div>
      </div>
    </li>
  );
}
