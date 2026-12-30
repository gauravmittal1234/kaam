'use client';

import { useState, useTransition } from 'react';
import { closePitchCameWithAction } from '@/app/actions/growth';
import { reach } from '@/components/forms';
import { Avatar, ButtonLink, Icon, useToast } from '@/components/ui';
import type { PitchCameWith } from '../pitch-door';
import styles from './came-with.module.css';

/** The pitch whose page brought them here, on top of their team's applicants. Only they see it. */
export function CameWith({ pitch, isReviewed }: { pitch: PitchCameWith; isReviewed: boolean }) {
  const [isClosed, setClosed] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (isClosed) return null;
  return (
    <section className={styles.card} aria-labelledby="came-with" data-testid="came-with">
      <Avatar name={pitch.candidateName} size="lg" />
      <div className={styles.words}>
        <h2 id="came-with">The pitch you came with</h2>
        <strong>{pitch.title ?? `For the ${pitch.roleTitle} role`}</strong>
        <p>
          {pitch.candidateName}, for {pitch.roleTitle}
        </p>
      </div>
      <div className={styles.do}>
        <ButtonLink
          variant="primary"
          href={
            pitch.applicationId
              ? `/hiring/applications/${pitch.applicationId}`
              : `/p/${pitch.token}`
          }
        >
          {pitch.applicationId ? 'Open the application' : 'Read it again'}
        </ButtonLink>
        <button
          type="button"
          className={styles.close}
          aria-label="Put this away"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await reach(() => closePitchCameWithAction(pitch.arrivalId));
              if (result.ok) setClosed(true);
              else toast(result.error);
            })
          }
        >
          <Icon name="x" size="sm" />
        </button>
      </div>
      {pitch.applicationId ? null : (
        <p className={styles.note}>
          To answer, reply to the message its link came in.{' '}
          {isReviewed ? 'New' : 'Once Rolish has checked your company, new'} pitches to your team
          arrive below.
        </p>
      )}
    </section>
  );
}
