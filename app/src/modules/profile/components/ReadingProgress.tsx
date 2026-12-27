'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { discardResumeAction } from '@/app/actions/profile';
import { Button, ButtonLink, Card, Frame, Icon, PageHeader } from '@/components/ui';
import { SetupStep } from './SetupStep';
import styles from './intake.module.css';

const POLL_MS = 1500;
const SLOW_AFTER_MS = 45_000;
const STEPS = ['Resume received', 'Reading your resume', 'Building your profile'];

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
        setElapsed(Date.now() - sinceMs);
        timer = setTimeout(check, POLL_MS);
      }
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [router, sinceMs]);

  // The job has no finer stages to report, so the middle step is "now" until it ends.
  const current = elapsed > 6000 ? 2 : 1;
  const slow = elapsed > SLOW_AFTER_MS;

  return (
    <Frame kind="single">
      <div className={styles.top}>
        {isSetup ? <SetupStep step={1} /> : null}
        <PageHeader
          title="Reading your resume"
          subtitle={
            slow
              ? 'This is taking longer than usual. You can keep waiting, or type your profile in instead.'
              : 'This usually takes under a minute. You can leave this page; it will be here when you come back.'
          }
        />
      </div>
      <Card>
        <div className={styles.reading} role="status" aria-live="polite">
          <div className={styles.sheet} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <b />
          </div>
          <ol className={styles.steps}>
            {STEPS.map((step, index) => {
              const state = index < current ? 'done' : index === current ? 'now' : 'next';
              return (
                <li key={step} data-state={state}>
                  <span className={styles.stepDot} aria-hidden="true">
                    {state === 'done' ? <Icon name="check" size="sm" /> : null}
                  </span>
                  {step}
                  {state === 'done' ? <span className="visually-hidden"> (done)</span> : null}
                </li>
              );
            })}
          </ol>
        </div>
        {slow ? (
          <div className={styles.instead}>
            <ButtonLink href="/onboarding/manual" size="sm">
              Fill it in myself
            </ButtonLink>
            <Button
              variant="ghost"
              size="sm"
              busy={cancelling}
              onClick={() =>
                startCancel(async () => {
                  await discardResumeAction();
                  router.refresh();
                })
              }
            >
              Cancel and start over
            </Button>
          </div>
        ) : null}
      </Card>
    </Frame>
  );
}
