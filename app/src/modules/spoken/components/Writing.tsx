'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dropSpokenAction } from '@/app/actions/spoken';
import { ConfirmButton } from '@/components/forms';
import { Icon } from '@/components/ui';
import { Bars } from './Bars';
import styles from './tell.module.css';

const POLL_MS = 1500;
const SLOW_AFTER_MS = 90_000;
/** A picture of talking. It says nothing about what was said. */
const WAVE = Array.from({ length: 44 }, (_, at) => 0.2 + 0.6 * Math.abs(Math.sin(at * 0.7)));

/** While the answers are written up. Moves on by itself when they are. */
export function Writing({
  sinceMs,
  isHeard: isHeardAtFirst,
}: {
  sinceMs: number;
  isHeard: boolean;
}) {
  const router = useRouter();
  const [isHeard, setHeard] = useState(isHeardAtFirst);
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    let isOver = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      setSlow(Date.now() - sinceMs > SLOW_AFTER_MS);
      try {
        const response = await fetch('/api/profile/spoken', { cache: 'no-store' });
        const body = (await response.json()) as { stage?: string; isHeard?: boolean };
        if (isOver) return;
        if (response.status === 401 || (body.stage && body.stage !== 'writing')) {
          router.refresh();
          return;
        }
        if (body.isHeard) setHeard(true);
      } catch {
        // A dropped request is fine: ask again.
      }
      if (!isOver) timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
  }, [router, sinceMs]);

  const steps = [
    { text: 'Writing down what you said', state: isHeard ? 'done' : 'now' },
    { text: 'Making profile lines of it', state: isHeard ? 'now' : 'next' },
    { text: 'You check every line', state: 'next' },
  ];
  return (
    <div className={styles.page}>
      <div className={styles.writing}>
        <div className={styles.wave}>
          <Bars levels={WAVE} />
        </div>
        <h1>Writing it up</h1>
        <p role="status" className={styles.lead}>
          {isSlow
            ? 'This is taking longer than usual. You can keep waiting or come back later.'
            : 'This usually takes under a minute. You can leave this page; it will be here when you come back.'}
        </p>
        <ol className={styles.steps}>
          {steps.map(({ text, state }) => (
            <li key={text} data-state={state}>
              <span aria-hidden="true">
                {state === 'done' ? <Icon name="check" size="sm" /> : null}
              </span>
              {text}
              {state === 'done' ? <span className="visually-hidden"> (done)</span> : null}
            </li>
          ))}
        </ol>
        {isHeard ? <p className={styles.note}>Your recordings are deleted.</p> : null}
        <ConfirmButton
          label="Stop and delete my answers"
          variant="ghost"
          title="Delete your answers?"
          question="What you said is erased. Your profile stays as it is."
          confirmLabel="Delete them"
          keepLabel="Keep going"
          isDestructive
          action={dropSpokenAction}
        />
      </div>
    </div>
  );
}
