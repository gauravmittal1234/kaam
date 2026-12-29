'use client';

import { useId, useState, type ReactNode } from 'react';
import { MAX_WEEKS, weeksText } from '../read';
import styles from './study.module.css';

export interface PlanStep {
  weeks: [number, number];
  name: string;
  title: ReactNode;
  actions: ReactNode[];
  outcome: ReactNode | null;
}

const STATE = { done: 'Done', now: 'Under way', later: 'Still to come' } as const;
type State = keyof typeof STATE;

/**
 * The plan on its weeks. Moved to a week, it shows what is finished by then, what is being worked
 * on and what is still to come. The whole plan stands below it whatever the week: nothing is
 * hidden from somebody who never touches it, or who prints it.
 */
export function StudyPlan({ steps }: { steps: PlanStep[] }) {
  const [week, setWeek] = useState<number | null>(null);
  const id = useId();
  const weeks = Math.min(MAX_WEEKS, Math.max(4, ...steps.map((step) => step.weeks[1])));
  const stateOf = ([from, to]: [number, number]): State | undefined =>
    week === null ? undefined : week > to ? 'done' : week >= from ? 'now' : 'later';
  const under = steps.filter((step) => stateOf(step.weeks) === 'now').map((step) => step.name);
  const done = steps.filter((step) => stateOf(step.weeks) === 'done').length;
  return (
    <div className={styles.plan} data-testid="study-plan">
      <div className={styles.chart} data-weeks={weeks}>
        <div className={styles.scale} aria-hidden="true">
          <span />
          <div>
            {Array.from({ length: weeks }, (_, index) => (
              <button
                key={index}
                type="button"
                tabIndex={-1}
                data-on={week === index + 1 || undefined}
                onClick={() => setWeek(week === index + 1 ? null : index + 1)}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>
        <ul>
          {steps.map((step, index) => (
            <li key={index} data-state={stateOf(step.weeks)}>
              <span>
                {step.name}
                <span className="visually-hidden">, {weeksText(step.weeks).toLowerCase()}</span>
              </span>
              <div>
                <i data-from={step.weeks[0]} data-to={step.weeks[1]} />
                {week === null ? null : <b data-from={week} data-to={week} aria-hidden="true" />}
              </div>
            </li>
          ))}
        </ul>
        <div className={styles.slide}>
          <label htmlFor={id}>Move through the weeks</label>
          <input
            id={id}
            type="range"
            min={1}
            max={weeks}
            step={1}
            value={week ?? 1}
            aria-valuetext={week === null ? 'The whole plan' : `Week ${week}`}
            onPointerDown={() => setWeek((now) => now ?? 1)}
            onKeyDown={(event) => {
              if (event.key.startsWith('Arrow') && week === null) {
                event.preventDefault();
                setWeek(1);
              }
            }}
            onChange={(event) => setWeek(Number(event.target.value))}
          />
        </div>
        <p className={styles.where} role="status" data-testid="study-week">
          {week === null ? (
            'Pick a week to see where the work would be.'
          ) : (
            <>
              <b>Week {week}.</b>{' '}
              {[
                under.length > 0 ? `Under way: ${under.join(', ')}.` : 'Nothing is under way.',
                done > 0 ? `${done} of ${steps.length} phases done.` : '',
              ]
                .filter(Boolean)
                .join(' ')}
              <button type="button" onClick={() => setWeek(null)}>
                Show the whole plan
              </button>
            </>
          )}
        </p>
      </div>
      <ol className={styles.steps}>
        {steps.map((step, index) => {
          const state = stateOf(step.weeks);
          return (
            <li key={index} data-state={state}>
              <div>
                <span>{weeksText(step.weeks)}</span>
                <h4>{step.title}</h4>
                {state ? <em>{STATE[state]}</em> : null}
              </div>
              <ul>
                {step.actions.map((action, at) => (
                  <li key={at}>{action}</li>
                ))}
              </ul>
              {step.outcome ? (
                <p>
                  <span>By the end of week {step.weeks[1]}</span>
                  {step.outcome}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
