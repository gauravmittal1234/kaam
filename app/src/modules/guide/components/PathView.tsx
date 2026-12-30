'use client';

import { useState, type ReactNode } from 'react';
import type { GuidePath } from '../types';
import { HidePath } from './GuideControls';
import { StepAt, StepMark } from './PathParts';
import styles from './path.module.css';

/**
 * The way to the first win, on Home: the steps in a line, and one of them open under it. A step that
 * can be done now can be opened with a press; the ticks come from the records alone.
 */
export function PathView({
  path,
  panels,
  canHide,
}: {
  path: GuidePath;
  /** The panel of each step that can be open. */
  panels: Partial<Record<string, ReactNode>>;
  canHide: boolean;
}) {
  const { steps, openId, done } = path;
  const [picked, setPicked] = useState<string | null>(null);
  const canOpen = (id: string | null) =>
    steps.some(
      (step) =>
        step.id === id && (step.state === 'ready' || step.state === 'waiting') && panels[id],
    );
  // Once the picked step is done the path goes on by itself.
  const current = canOpen(picked) ? picked : openId;
  if (!current) return null;
  return (
    <section className={styles.path} data-testid="get-started" aria-label="Get started">
      <header className={styles.top}>
        <p>
          <b>Get started</b>
          <span data-testid="path-count">
            {done} of {steps.length} done
          </span>
        </p>
        {canHide ? <HidePath /> : null}
      </header>
      <ol className={styles.steps} data-count={steps.length} aria-label="Steps">
        {steps.map((step, index) => {
          const inside = <StepMark step={step} index={index} />;
          const isCurrent = step.id === current;
          return (
            <li
              key={step.id}
              data-state={step.state}
              data-testid={`path-${step.id}`}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {!isCurrent && canOpen(step.id) ? (
                <button type="button" onClick={() => setPicked(step.id)}>
                  {inside}
                </button>
              ) : (
                <span>{inside}</span>
              )}
            </li>
          );
        })}
      </ol>
      <StepAt steps={steps} openId={current} />
      <div key={current} className={styles.open} data-testid="next-steps">
        {panels[current]}
      </div>
    </section>
  );
}
