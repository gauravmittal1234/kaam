'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { discardResumeAction } from '@/app/actions/profile';
import { Problem, reach } from '@/components/forms';
import { Button, ButtonLink, Icon, PageHeader } from '@/components/ui';
import { SetupStep } from './SetupStep';
import styles from './intake.module.css';

const POLL_MS = 1500;
const SLOW_AFTER_MS = 45_000;
/** The sheet's lines, by width. A picture of a resume: it says nothing about this one. */
const LINES = [
  ['name', 'short'],
  ['head', 'full', 'long', 'full'],
  ['head', 'long', 'full', 'mid'],
  ['head', 'mid', 'long'],
];

/**
 * Shown while the background job reads the resume. Asks the server for the stage
 * every second and a half and moves on by itself when the reading is done.
 */
export function ReadingProgress({
  sinceMs,
  isSetup = false,
}: {
  sinceMs: number;
  isSetup?: boolean;
}) {
  const router = useRouter();
  const [elapsed, setElapsed] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [cancelling, startCancel] = useTransition();

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch('/api/profile/resume-status', { cache: 'no-store' });
        if (response.status === 401) {
          router.refresh();
          return;
        }
        const body = (await response.json()) as { stage?: string };
        if (!stopped && body.stage && body.stage !== 'reading') {
          router.refresh();
          return;
        }
      } catch {
        // A dropped request is fine: ask again.
      }
      if (!stopped) {
        timer = setTimeout(check, POLL_MS);
      }
    };
    timer = setTimeout(check, POLL_MS);
    // The seconds are the real ones, since the resume came in.
    const count = () => setElapsed(Math.max(0, Date.now() - sinceMs));
    const clock = setInterval(count, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, [router, sinceMs]);

  const slow = elapsed > SLOW_AFTER_MS;

  const seconds = Math.floor(elapsed / 1000);

  return (
    <div className={styles.reading}>
      <div className={`${styles.top} ${styles.readingTop}`}>
        {isSetup ? <SetupStep step="resume" part={0.5} /> : null}
        <PageHeader
          title="Reading your resume"
          subtitle="You can leave this page. It will be here when you come back."
        />
      </div>
      <div className={styles.sheet} aria-hidden="true">
        {LINES.map((part, at) => (
          <div key={at}>
            {part.map((width, line) => (
              <i key={line} data-width={width} />
            ))}
          </div>
        ))}
        <b />
      </div>
      <div className={styles.readingWords}>
        <p role="status">
          {slow
            ? 'This is taking longer than usual. You can keep waiting, or type your profile in instead.'
            : 'This usually takes under a minute.'}
        </p>
        <ol className={styles.steps}>
          <li data-state="done">
            <span className={styles.stepDot} aria-hidden="true">
              <Icon name="check" size="sm" />
            </span>
            Received
            <span className="visually-hidden"> (done)</span>
          </li>
          <li data-state="now">
            <span className={styles.stepDot} aria-hidden="true" />
            Reading
            <span className={styles.seconds} role="timer" aria-live="off">
              {seconds > 0 && seconds < 600 ? `${seconds}s` : ''}
            </span>
          </li>
          <li data-state="next">
            <span className={styles.stepDot} aria-hidden="true" />
            You check it
          </li>
        </ol>
        {slow ? (
          <div className={styles.actions}>
            <ButtonLink href="/onboarding/manual">Fill it in myself</ButtonLink>
            <Button
              variant="ghost"
              busy={cancelling}
              onClick={() =>
                startCancel(async () => {
                  setProblem(null);
                  const result = await reach(discardResumeAction);
                  if (!result.ok) setProblem(result.error);
                  else router.refresh();
                })
              }
            >
              Cancel and start over
            </Button>
            <Problem error={problem} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
