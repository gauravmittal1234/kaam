'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui';
import { workOut, writeAmount } from '../sums';
import type { Guesstimate } from '../types';
import styles from './prep.module.css';

const SIGN = { multiply: '×', divide: '÷', add: '+', subtract: '−' } as const;

/** One way to work an estimate out. Any number can be changed, and the answer follows. */
export function Calculator({
  estimate,
}: {
  estimate: Pick<Guesstimate, 'inputs' | 'steps' | 'results'>;
}) {
  const id = useId();
  const first = () => estimate.inputs.map((input) => String(input.value));
  const [typed, setTyped] = useState(first);
  const isChanged = typed.some((value, index) => value !== String(estimate.inputs[index]?.value));
  const inputs = estimate.inputs.map((input, index) => {
    const text = (typed[index] ?? '').replace(/,/g, '').trim();
    return { ...input, value: text === '' ? NaN : Number(text) };
  });
  // The stored results until something is changed: they are the ones the text speaks of.
  const results = isChanged ? workOut(inputs, estimate.steps) : estimate.results;
  const label = new Map([
    ...estimate.inputs.map((input) => [input.id, input.label] as const),
    ...estimate.steps.map((step) => [step.id, step.label] as const),
  ]);
  const last = estimate.steps.length - 1;
  return (
    <div className={styles.calculator}>
      <div className={styles.knobs}>
        {estimate.inputs.map((input, index) => (
          <div key={input.id}>
            <label htmlFor={`${id}-${input.id}`}>
              {input.label}
              {input.basis === 'assumption' ? <span>Assumed</span> : null}
            </label>
            <span>
              <input
                id={`${id}-${input.id}`}
                value={typed[index]}
                inputMode="decimal"
                autoComplete="off"
                maxLength={16}
                onChange={(event) =>
                  setTyped(typed.map((it, at) => (at === index ? event.target.value : it)))
                }
              />
              {input.unit}
            </span>
          </div>
        ))}
        {isChanged ? (
          <Button size="sm" variant="ghost" onClick={() => setTyped(first())}>
            Put the numbers back
          </Button>
        ) : null}
      </div>
      <div className={styles.workings} aria-live="polite">
        {results ? (
          <ol>
            {estimate.steps.map((step, index) => (
              <li key={step.id} data-last={index === last || undefined}>
                <span>
                  {step.label}
                  <small>
                    {label.get(step.left)} {SIGN[step.operation]} {label.get(step.right)}
                  </small>
                </span>
                <strong>{writeAmount(results[index] ?? 0, step.unit)}</strong>
              </li>
            ))}
          </ol>
        ) : (
          <p>These numbers do not work out. Check the one you changed.</p>
        )}
      </div>
    </div>
  );
}
