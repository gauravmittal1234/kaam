import type { ReactNode } from 'react';
import { ProgressStrip } from './Charts';
import styles from './StepView.module.css';

/**
 * One question fills the screen: what it asks, the answer, and Next. Put it inside the `form` of
 * the step, so Enter goes on. On a phone the buttons stay above the keyboard's side of the page.
 */
export function StepView({
  step,
  of,
  progress,
  title,
  help,
  live,
  back,
  next,
  children,
}: {
  step: number;
  of: number;
  /** In place of "Step 1 of 4", when these questions are one step of something longer. */
  progress?: ReactNode;
  /** The question itself, as the title of the page. */
  title: string;
  /** One line, only when the question is not enough. */
  help?: ReactNode;
  /** What the answers add up to so far: "38 jobs fit". Read out when it changes. */
  live?: ReactNode;
  /** A quiet button or link. None on the first step. */
  back?: ReactNode;
  /** The filled button. */
  next: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.view} data-fill="step">
      <div className={styles.progress}>
        {progress ?? (
          <ProgressStrip label={`Step ${step} of ${of}`} value={step} of={of} isLabelShown />
        )}
      </div>
      {/* A new question comes in; the frame around it stays. */}
      <div key={step} className={styles.question}>
        <h1>{title}</h1>
        {help ? <p className={styles.help}>{help}</p> : null}
        <div className={styles.answer}>{children}</div>
      </div>
      <div className={styles.foot} data-action-bar>
        {live ? (
          <p className={styles.live} role="status">
            {live}
          </p>
        ) : null}
        <div className={styles.buttons}>
          {back}
          <span />
          {next}
        </div>
      </div>
    </div>
  );
}
