'use client';

import { useRouter } from 'next/navigation';
import { sayHowItWentAction } from '@/app/actions/interviews';
import { Problem, useRun } from '@/components/forms';
import { Button, useToast } from '@/components/ui';
import { OUTCOME_LABEL, OUTCOMES, type InterviewOutcome } from '../types';
import styles from './how-it-went.module.css';

const SAID: Record<InterviewOutcome, string> = {
  moved_on: 'Good news. Add the next round once you have its time.',
  waiting: 'Noted. You are asked again in a week.',
  not_a_fit: 'Noted. It is under Not a fit now.',
};

/** An interview that is over, answered with one press. The company is not told. */
export function HowItWent({
  interviewId,
  about,
  hasApplication,
}: {
  interviewId: number;
  /** "Product Manager, Acme": for whoever hears the page. */
  about: string;
  /** "Not a fit" ends an application here too. */
  hasApplication: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <div className={styles.went} data-testid="how-it-went">
      <div role="group" aria-label={`How it went: ${about}`}>
        {OUTCOMES.map((outcome) => (
          <Button
            key={outcome}
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(
                () => sayHowItWentAction(interviewId, outcome),
                () => {
                  toast(outcome === 'not_a_fit' && !hasApplication ? 'Noted.' : SAID[outcome]);
                  router.refresh();
                },
              )
            }
          >
            {OUTCOME_LABEL[outcome]}
          </Button>
        ))}
      </div>
      <Problem error={error} />
    </div>
  );
}
