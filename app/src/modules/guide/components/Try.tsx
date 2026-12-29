'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button, ButtonLink, Icon } from '@/components/ui';
import styles from './try.module.css';

export interface TryStep {
  /** What happens, in the reader's words. */
  title: string;
  /** What to do here, in one line. */
  hint: string;
  stage: ReactNode;
}

/**
 * A small working copy of Rolish with a made-up job: the steps at the side, the one that is
 * open on the stage. Everything lives in this page. Nothing is saved, read or sent.
 */
export function Try({
  steps,
  at,
  onGo,
  end,
  children,
}: {
  steps: TryStep[];
  /** From 0. */
  at: number;
  onGo: (step: number) => void;
  /** Where to go after the last step. */
  end: { href: string; label: string };
  /** Under the steps: what is always true. */
  children?: ReactNode;
}) {
  const stage = useRef<HTMLHeadingElement>(null);
  const [isMoved, setMoved] = useState(false);
  const step = steps[at] as TryStep;
  const go = (next: number, isByFoot: boolean) => {
    setMoved(true);
    onGo(next);
    // The button that was pressed changes or goes: the keyboard moves to what has come.
    if (isByFoot)
      requestAnimationFrame(() => {
        stage.current?.focus({ preventScroll: true });
        stage.current?.scrollIntoView({ block: 'nearest' });
      });
  };
  return (
    <section className={styles.try} aria-label="Try it" data-testid="try-it">
      <div className={styles.side}>
        <ol className={styles.steps}>
          {steps.map((one, index) => (
            <li key={one.title} data-done={index < at || undefined}>
              <button
                type="button"
                aria-current={index === at ? 'step' : undefined}
                onClick={() => go(index, false)}
              >
                <span className={styles.number}>
                  {index < at ? <Icon name="check" size="sm" /> : index + 1}
                </span>
                <span className={styles.name}>{one.title}</span>
              </button>
            </li>
          ))}
        </ol>
        {children}
      </div>
      <div className={styles.main}>
        <div className={styles.ask}>
          <h2 ref={stage} tabIndex={-1}>
            <span className="visually-hidden">{`Step ${at + 1} of ${steps.length}: `}</span>
            {step.title}
          </h2>
          <p>{step.hint}</p>
        </div>
        <div key={at} className={styles.stage} data-moved={isMoved || undefined}>
          {step.stage}
        </div>
        <div className={styles.foot}>
          <span>
            <Icon name="info" size="sm" />
            Made-up jobs and people. Nothing here is saved or sent.
          </span>
          {at > 0 ? (
            <Button variant="ghost" onClick={() => go(at - 1, true)}>
              Back
            </Button>
          ) : null}
          {at < steps.length - 1 ? (
            <Button variant="primary" onClick={() => go(at + 1, true)}>
              Next
            </Button>
          ) : (
            <ButtonLink href={end.href} variant="primary">
              {end.label}
            </ButtonLink>
          )}
        </div>
      </div>
    </section>
  );
}

/** Pick one or some: small buttons that stay pressed. */
export function Picks<Value extends string>({
  label,
  options,
  picked,
  onPick,
}: {
  label: string;
  options: readonly { value: Value; label: string }[];
  picked: readonly Value[];
  onPick: (value: Value) => void;
}) {
  return (
    <div className={styles.picks} role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={picked.includes(option.value)}
            onClick={() => onPick(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
