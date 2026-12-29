'use client';

import { useId, useState, type RefObject } from 'react';
import { Button, Card, Field, Icon, TextAreaField } from '@/components/ui';
import { isNeeded, type CheckAnswer, type CheckAnswers } from '../checks';
import type { Step } from './steps';
import type { Skill } from './use-profile-draft';
import styles from './check.module.css';

const MAX: Record<string, number> = { fullName: 120, headline: 200, location: 120, summary: 2000 };

/** What the person said about a step, in a few words. Null while it is still asked. */
function answerOf(step: Step, answers: CheckAnswers, isOpen: boolean): string | null {
  if (isOpen) return null;
  const said = step.refs.map((ref) => answers[ref]);
  if (said.every((each) => each === 'out')) return 'You left this out.';
  if (said.includes('out')) return 'You left some of these out.';
  return said.every((each) => each === 'right') ? 'You said this is right.' : 'You changed this.';
}

/** One doubtful line: what we made of it, what the resume says, and three answers. */
export function CheckStep({
  step,
  at,
  count,
  isOpen,
  answers,
  skills,
  near,
  title,
  asked,
  left,
  onMove,
  onAnswer,
  onRewrite,
  onEdit,
  onShowResume,
}: {
  step: Step;
  /** Counted from 1. */
  at: number;
  count: number;
  isOpen: boolean;
  answers: CheckAnswers;
  skills: Skill[];
  /** The line of the resume that comes nearest. */
  near: string | null;
  title: RefObject<HTMLHeadingElement | null>;
  /** How often they tried to confirm with this one still open. */
  asked: number;
  /** The lines still open, this one among them. */
  left: number;
  onMove: (by: 1 | -1) => void;
  onAnswer: (answers: CheckAnswers) => void;
  /** New words for a fact or a line. Empty: it is left out. */
  onRewrite: (text: string) => void;
  /** A job or a school has fields of its own. */
  onEdit: () => void;
  onShowResume: (() => void) | null;
}) {
  const [isFixing, setFixing] = useState(false);
  const all = (answer: CheckAnswer): CheckAnswers =>
    Object.fromEntries(step.refs.map((ref) => [ref, answer]));
  const status = answerOf(step, answers, isOpen);
  const canLeave = !step.refs.some(isNeeded);
  const name = useId();
  return (
    <Card
      role="region"
      aria-labelledby={name}
      className={styles.step}
      data-testid="profile-check"
      data-asked={asked > 0 || undefined}
    >
      {asked > 0 ? (
        <p key={asked} role="alert" className={styles.asked}>
          <Icon name="alert" size="sm" />
          <span>
            {left === 1
              ? 'One line still needs your answer. This is it.'
              : `${left} lines still need your answer. This is the first.`}
          </span>
        </p>
      ) : null}
      <div className={styles.stepTop}>
        <h2 id={name} ref={title} tabIndex={-1}>
          <span className="visually-hidden">
            Line {at} of {count} to check.{' '}
          </span>
          We read {step.what} as
        </h2>
        {count > 1 ? (
          <div className={styles.moves}>
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              aria-label="The line before"
              title="The line before"
              disabled={at === 1}
              onClick={() => onMove(-1)}
            >
              <Icon name="back" size="sm" />
            </Button>
            <span aria-hidden="true">
              {at} of {count}
            </span>
            <Button
              size="sm"
              variant="ghost"
              iconOnly
              aria-label="The next line"
              title="The next line"
              disabled={at === count}
              onClick={() => onMove(1)}
            >
              <Icon name="next" size="sm" />
            </Button>
          </div>
        ) : null}
      </div>
      {isFixing && step.kind === 'skills' ? (
        <PickSkills
          skills={skills.filter((skill) => skill.ref !== null && step.refs.includes(skill.ref))}
          answers={answers}
          onCancel={() => setFixing(false)}
          onSave={onAnswer}
        />
      ) : isFixing ? (
        <Rewrite
          step={step}
          onCancel={() => setFixing(false)}
          onSave={onRewrite}
          canBeEmpty={canLeave}
        />
      ) : (
        <>
          <div className={styles.read}>
            <p className={styles.said} data-long={step.said.length > 160 || undefined}>
              {step.said}
            </p>
            {step.more ? <p className={styles.more}>{step.more}</p> : null}
          </div>
          <div className={styles.proof}>
            {status ? (
              <p>
                <Icon name="check" size="sm" />
                {status}
              </p>
            ) : near ? (
              <p>
                Your resume does not say it in these words. The closest line is: <q>{near}</q>
              </p>
            ) : (
              <p>We could not find these words in your resume. Are they right?</p>
            )}
            {onShowResume ? (
              <Button
                size="sm"
                variant="ghost"
                className={styles.onPhone}
                aria-haspopup="dialog"
                onClick={onShowResume}
              >
                Show my resume
              </Button>
            ) : null}
          </div>
          <div className={styles.answers}>
            {/* Nothing here is the expected answer: these words are not in the resume. */}
            <Button onClick={() => onAnswer(all('right'))}>Right</Button>
            <Button
              onClick={() =>
                step.kind === 'job' || step.kind === 'school' ? onEdit() : setFixing(true)
              }
            >
              Fix
            </Button>
            {canLeave ? <Button onClick={() => onAnswer(all('out'))}>Leave out</Button> : null}
          </div>
          {!canLeave ? (
            <p className={styles.aside}>Your name is needed, so it can only be right or fixed.</p>
          ) : step.under ? (
            <p className={styles.aside}>
              Leaving out the job leaves out its{' '}
              {step.under === 1 ? 'one line' : `${step.under} lines`} too.
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}

function Rewrite({
  step,
  canBeEmpty,
  onCancel,
  onSave,
}: {
  step: Step;
  canBeEmpty: boolean;
  onCancel: () => void;
  onSave: (text: string) => void;
}) {
  const [text, setText] = useState(step.said);
  const [error, setError] = useState<string | undefined>();
  const [field] = step.refs;
  const shared = {
    label: 'What it should say',
    name: 'rewrite',
    value: text,
    maxLength: MAX[field ?? ''] ?? 600,
    error,
    // The person pressed Fix to type here.
    autoFocus: true,
  };
  const isShort = step.kind === 'fact' && step.key !== 'summary';
  return (
    <form
      noValidate
      className={styles.fix}
      onInput={() => setError(undefined)}
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() && !canBeEmpty) setError('Your name is needed.');
        else onSave(text.trim());
      }}
    >
      {isShort ? (
        <Field {...shared} onChange={(event) => setText(event.target.value)} />
      ) : (
        <TextAreaField {...shared} rows={4} onChange={(event) => setText(event.target.value)} />
      )}
      <div className={styles.answers}>
        <Button type="submit" variant="primary">
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/** Skills are asked about together. Fixing them is choosing which are true. */
function PickSkills({
  skills,
  answers,
  onCancel,
  onSave,
}: {
  skills: Skill[];
  answers: CheckAnswers;
  onCancel: () => void;
  onSave: (answers: CheckAnswers) => void;
}) {
  const [out, setOut] = useState<ReadonlySet<string>>(
    () => new Set(skills.flatMap(({ ref }) => (ref && answers[ref] === 'out' ? [ref] : []))),
  );
  return (
    <form
      className={styles.fix}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(
          Object.fromEntries(
            skills.flatMap(({ ref }) => (ref ? [[ref, out.has(ref) ? 'out' : 'right']] : [])),
          ),
        );
      }}
    >
      <fieldset className={styles.pick}>
        <legend>Keep only what is true</legend>
        {skills.map(({ uid, ref, name }, index) => (
          <label key={uid}>
            <input
              type="checkbox"
              autoFocus={index === 0}
              checked={ref !== null && !out.has(ref)}
              onChange={(event) => {
                if (!ref) return;
                const next = new Set(out);
                if (event.target.checked) next.delete(ref);
                else next.add(ref);
                setOut(next);
              }}
            />
            {name}
          </label>
        ))}
      </fieldset>
      <div className={styles.answers}>
        <Button type="submit" variant="primary">
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
