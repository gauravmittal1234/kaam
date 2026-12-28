'use client';

import { dropSpokenAction, retrySpokenAction } from '@/app/actions/spoken';
import { Problem, useRun } from '@/components/forms';
import { Button, ButtonLink, Icon } from '@/components/ui';
import type { Failure, HeardAnswer } from '../types';
import styles from './tell.module.css';
import { Transcript } from './Transcript';

const WORDS: Record<Failure, { title: string; text: string }> = {
  service: {
    title: 'We could not write it up',
    text: 'Something went wrong on our side, not with what you said.',
  },
  limit: {
    title: 'Rolish has read its fill for today',
    text: 'We reached our daily limit for this. Try again tomorrow, or fill it in by hand.',
  },
  silent: {
    title: 'We could not hear you',
    text: 'There was no voice in your recordings. Check your microphone and tell it again, or type your answers.',
  },
  nothing: {
    title: 'We could not make a line of that',
    text: 'Say a little more about your work: what you do, where, and what got better because of you.',
  },
};

export function NotWritten({
  failure,
  canRetry,
  answers,
  hasProfile,
}: {
  failure: Failure;
  canRetry: boolean;
  answers: HeardAnswer[];
  hasProfile: boolean;
}) {
  const again = useRun();
  const over = useRun();
  const { title, text } = WORDS[failure];
  return (
    <div className={styles.page}>
      <div className={styles.writing}>
        <span className={styles.badge} data-trouble aria-hidden="true">
          <Icon name="alert" />
        </span>
        <h1>{title}</h1>
        <p className={styles.lead}>
          {text}
          {failure === 'service' && !canRetry ? ' Your recordings are deleted by now.' : ''}
        </p>
        <div className={styles.go}>
          {canRetry ? (
            <Button
              variant="primary"
              busy={again.pending}
              onClick={() => again.run(retrySpokenAction)}
            >
              Try again
            </Button>
          ) : null}
          <Button
            variant={canRetry ? 'outline' : 'primary'}
            busy={over.pending}
            onClick={() => over.run(dropSpokenAction)}
          >
            Tell it again
          </Button>
          <ButtonLink href={hasProfile ? '/profile' : '/onboarding/manual'} variant="ghost">
            Fill it in myself
          </ButtonLink>
        </div>
        <Problem error={again.error ?? over.error} />
        {answers.some((answer) => answer.text) ? <Transcript answers={answers} /> : null}
      </div>
    </div>
  );
}
