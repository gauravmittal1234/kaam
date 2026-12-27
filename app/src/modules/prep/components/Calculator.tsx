'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui';
import { isPercent } from '../figures';
import { workOut, writeAmount } from '../sums';
import type { Guesstimate } from '../types';
import styles from './prep.module.css';

const SIGN = { multiply: '×', divide: '÷', add: '+', subtract: '−' } as const;

/** How far a slider goes: from nothing to about three times the first figure, in round steps. */
function reachOf(value: number, unit: string) {
  if (value <= 0) return null;
  const size = 10 ** Math.floor(Math.log10(value));
  const most = isPercent(unit) ? Math.min(100, value * 3) : value * 3;
  const step = size / (value / size >= 3 ? 10 : 20);
  return { most: Math.ceil(most / step) * step, step };
}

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
  const change = (at: number, to: string) =>
    setTyped(typed.map((it, index) => (index === at ? to : it)));
  const answer = estimate.steps[last];
  return (
    <div className={styles.calculator}>
      {answer ? (
        <p className={styles.answerNow} aria-live="polite">
          {answer.label}
          <strong>{results ? writeAmount(results[last] ?? 0, answer.unit) : 'Not yet'}</strong>
        </p>
      ) : null}
      <div className={styles.knobs}>
        {estimate.inputs.map((input, index) => {
          const reach = reachOf(input.value, input.unit);
          const now = inputs[index]?.value ?? NaN;
          return (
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
                  onChange={(event) => change(index, event.target.value)}
                />
                {input.unit}
              </span>
              {reach ? (
                <input
                  type="range"
                  aria-label={`${input.label}, slider`}
                  min={0}
                  max={reach.most}
                  step={reach.step}
                  value={Number.isFinite(now) ? Math.min(now, reach.most) : 0}
                  onChange={(event) => change(index, event.target.value)}
                />
              ) : null}
            </div>
          );
        })}
        {isChanged ? (
          <Button size="sm" variant="ghost" onClick={() => setTyped(first())}>
            Put the numbers back
          </Button>
        ) : null}
      </div>
      <div className={styles.workings}>
        {results ? (
          <ol>
            {estimate.steps.map((step, index) => (
              <li key={step.id}>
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
          <p role="status">These numbers do not work out. Check the one you changed.</p>
        )}
      </div>
    </div>
  );
}
