import type { ReactNode } from 'react';
import { Icon } from '@/components/ui';
import type { PathStep } from '../types';
import styles from './path.module.css';

const STATE_WORD: Record<PathStep['state'], string> = {
  done: 'done',
  skipped: 'not for you',
  ready: 'to do',
  waiting: 'waiting',
  locked: 'later',
};

/** What a step's mark shows: a tick, a clock, a dash, or its number. */
export function StepMark({ step, index }: { step: PathStep; index: number }) {
  const icon = { done: 'check', waiting: 'clock', skipped: 'dash' } as const;
  return (
    <>
      <span className={styles.mark} aria-hidden="true">
        {step.state in icon ? (
          <Icon name={icon[step.state as keyof typeof icon]} size="sm" />
        ) : (
          index + 1
        )}
      </span>
      <span className={styles.name}>{step.label}</span>
      <span className="visually-hidden"> ({STATE_WORD[step.state]})</span>
    </>
  );
}

/** For a phone, where the marks stand without their names: the one they are at, in words. */
export function StepAt({ steps, openId }: { steps: PathStep[]; openId: string | null }) {
  const index = steps.findIndex((step) => step.id === openId);
  if (index < 0) return null;
  return (
    <p className={styles.at} aria-hidden="true">
      Step {index + 1} of {steps.length}: <b>{steps[index]!.label}</b>
    </p>
  );
}

/** The steps alone, for a screen that already holds the first of them. Nothing to press. */
export function PathSteps({ steps, openId }: { steps: PathStep[]; openId: string | null }) {
  return (
    <div className={styles.alone}>
      <ol className={styles.steps} data-count={steps.length} aria-label="Get started">
        {steps.map((step, index) => (
          <li
            key={step.id}
            data-state={step.state}
            aria-current={step.id === openId ? 'step' : undefined}
          >
            <span>
              <StepMark step={step} index={index} />
            </span>
          </li>
        ))}
      </ol>
      <StepAt steps={steps} openId={openId} />
    </div>
  );
}

/** One step, opened: what to do and why in two lines, one button, and what it leads to. */
export function PathPanel({
  title,
  isPageTitle,
  children,
  actions,
  picture,
  note,
  ...data
}: {
  title: string;
  /** Before there is anything else on Home, the step is what the page is about. */
  isPageTitle?: boolean;
  children: ReactNode;
  actions?: ReactNode;
  picture: ReactNode;
  /** Above the title: what just happened, or whose turn it is. */
  note?: { icon: 'check' | 'clock'; text: string };
  /** It says that the company is in review, so Home does not say it again. */
  'data-says-review'?: string;
}) {
  const Title = isPageTitle ? 'h1' : 'h2';
  return (
    <div className={styles.panel} {...data}>
      <div className={styles.words}>
        {note ? (
          <p className={styles.note} data-icon={note.icon}>
            <Icon name={note.icon} size="sm" />
            {note.text}
          </p>
        ) : null}
        <Title>{title}</Title>
        <p className={styles.text}>{children}</p>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
      <div className={styles.picture}>{picture}</div>
    </div>
  );
}
