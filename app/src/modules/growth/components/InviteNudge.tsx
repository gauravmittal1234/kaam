'use client';

import { useEffect, useState } from 'react';
import { markNudgeAction } from '@/app/actions/growth';
import { reach } from '@/components/forms';
import { Button, ButtonLink } from '@/components/ui';
import styles from './invite-nudge.module.css';

/** Asked once, after a pitch went or was answered. Seeing it is what uses it up. */
export function InviteNudge({
  isAnswered,
  pitches,
}: {
  isAnswered: boolean;
  /** Null: nothing is given, so nothing is promised. */
  pitches: number | null;
}) {
  const [isClosed, setClosed] = useState(false);
  useEffect(() => {
    void reach(() => markNudgeAction('shown'));
  }, []);
  if (isClosed) return null;
  return (
    <section className={styles.nudge} aria-labelledby="nudge" data-testid="invite-nudge">
      <div>
        <h2 id="nudge">
          {isAnswered ? 'Your pitch got a reply.' : 'Your pitch is out.'} Who else is looking?
        </h2>
        <p>
          {pitches === null
            ? 'Send a friend your link, and you see here when they send a first pitch too.'
            : `Send a friend your link. When they send a first pitch, you each get ${pitches} more.`}
        </p>
      </div>
      <div className={styles.do}>
        <ButtonLink href="/invite-friends" variant="primary">
          Invite a friend
        </ButtonLink>
        <Button
          variant="ghost"
          onClick={() => {
            setClosed(true);
            void reach(() => markNudgeAction('closed'));
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}
