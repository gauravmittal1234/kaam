'use client';

import { useState } from 'react';
import { setRoleCriteriaAction } from '@/app/actions/scorecards';
import { Problem, useRun } from '@/components/forms';
import { Button, Dialog, Field, Icon, useToast, type ButtonVariant } from '@/components/ui';
import { refusedBecause } from '../question-rules';
import {
  CRITERIA_LIBRARY,
  CRITERION_LIMIT,
  FEWEST_CRITERIA,
  HINT_LIMIT,
  MOST_CRITERIA,
  type CriterionInput,
} from '../scorecard-rules';
import styles from './scores.module.css';

const BLANK: CriterionInput = { name: '', hint: '' };

/** The three to six things a team looks for in a role, written once and used by everybody. */
export function CriteriaButton({
  roleId,
  criteria,
  variant,
}: {
  roleId: number;
  criteria: { name: string; hint: string | null }[];
  variant?: ButtonVariant;
}) {
  const [isOpen, setOpen] = useState(false);
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const start = (): CriterionInput[] =>
    criteria.length > 0
      ? criteria.map(({ name, hint }) => ({ name, hint: hint ?? '' }))
      : [BLANK, BLANK, BLANK];
  const [typed, setTyped] = useState(start);
  const set = (at: number, change: Partial<CriterionInput>) =>
    setTyped(typed.map((each, index) => (index === at ? { ...each, ...change } : each)));
  const filled = typed.filter(({ name }) => name.trim());
  const ideas = CRITERIA_LIBRARY.filter(
    ({ name }) => !typed.some((each) => each.name.trim().toLowerCase() === name.toLowerCase()),
  );
  /** Into the first empty line, else a new one. */
  const take = (idea: CriterionInput) => {
    const empty = typed.findIndex(({ name }) => !name.trim());
    if (empty >= 0) set(empty, idea);
    else if (typed.length < MOST_CRITERIA) setTyped([...typed, idea]);
  };
  const isFull = filled.length >= MOST_CRITERIA;
  return (
    <>
      <Button
        variant={variant}
        size={criteria.length > 0 ? 'sm' : undefined}
        aria-haspopup="dialog"
        data-testid="criteria-open"
        onClick={() => {
          setTyped(start());
          setError(null);
          setOpen(true);
        }}
      >
        {criteria.length > 0 ? 'Change' : 'Agree what to look for'}
      </Button>
      <Dialog
        title="What do you look for?"
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button
              variant="primary"
              busy={pending}
              onClick={() =>
                run(
                  () => setRoleCriteriaAction(roleId, filled),
                  () => {
                    setOpen(false);
                    toast('Saved. Everybody on the team scores with these.');
                  },
                )
              }
            >
              Save for the team
            </Button>
            <Button variant="quiet" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </>
        }
      >
        <div className={styles.editor}>
          <p>
            {FEWEST_CRITERIA} to {MOST_CRITERIA} things about the work. Each interviewer scores the
            same ones, on their own. They are fixed once the first person has scored.
          </p>
          <ol className={styles.lines}>
            {typed.map((each, index) => {
              const why = refusedBecause(each.name) ?? refusedBecause(each.hint);
              return (
                <li key={index} data-testid="criterion">
                  <Field
                    label={`Thing ${index + 1}`}
                    hideLabel
                    name={`criterion-${index}`}
                    placeholder={index === 0 ? 'For example, Finds the real problem' : 'Name it'}
                    maxLength={CRITERION_LIMIT}
                    autoComplete="off"
                    value={each.name}
                    error={why?.replace('ask about', 'score')}
                    onChange={(event) => set(index, { name: event.target.value })}
                  />
                  <Field
                    label={`What good looks like for thing ${index + 1}`}
                    hideLabel
                    name={`criterion-hint-${index}`}
                    placeholder="What good looks like (optional)"
                    maxLength={HINT_LIMIT}
                    autoComplete="off"
                    value={each.hint}
                    onChange={(event) => set(index, { hint: event.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={`Remove thing ${index + 1}`}
                    onClick={() => setTyped(typed.filter((_, at) => at !== index))}
                  >
                    <Icon name="x" size="sm" />
                  </button>
                </li>
              );
            })}
          </ol>
          {typed.length < MOST_CRITERIA ? (
            <Button size="sm" onClick={() => setTyped([...typed, BLANK])}>
              <Icon name="plus" size="sm" />
              Add one
            </Button>
          ) : null}
          {ideas.length > 0 && !isFull ? (
            <div className={styles.ideas} role="group" aria-label="Ideas">
              {ideas.map((idea) => (
                <button key={idea.name} type="button" title={idea.hint} onClick={() => take(idea)}>
                  <Icon name="plus" size="sm" />
                  {idea.name}
                </button>
              ))}
            </div>
          ) : null}
          <Problem error={error} />
        </div>
      </Dialog>
    </>
  );
}
