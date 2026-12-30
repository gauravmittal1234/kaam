'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { startPracticeAction } from '@/app/actions/practice';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon, type IconName } from '@/components/ui';
import { PLAN } from '../bank';
import {
  ASKED_LABEL,
  ASKER,
  KIND_ABOUT,
  KIND_LABEL,
  KINDS,
  LENGTHS,
  MINUTES_EACH,
  type PracticeKind,
} from '../types';
import { Dial } from './Dial';
import phone from '@/components/ui/phone.module.css';
import styles from './setup.module.css';

const KIND_ICON: Record<PracticeKind, IconName> = {
  recruiter: 'chat',
  hiring_manager: 'briefcase',
  skills: 'gear',
  mixed: 'sliders',
};
/** A voice as the dial shows it. Drawn, never heard. */
const LEVELS = [
  3, 5, 2, 6, 8, 4, 3, 7, 9, 6, 4, 2, 5, 7, 4, 8, 6, 3, 5, 9, 7, 4, 6, 8, 5, 3, 7, 9, 6, 8, 5, 7, 9,
  6, 8, 7, 5,
].map((level) => level / 10);

/** Who asks, how many questions, and how to answer. What it will ask about changes with it. */
export function Setup({
  prepId,
  from,
  start,
  canSpeak,
  left,
  reason,
  passLine,
}: {
  prepId: number | null;
  /** Whose questions they are: "Senior Product Manager at Tidewater Pay". */
  from: string | null;
  start: { kind: PracticeKind; count: 3 | 5 | 8 };
  canSpeak: boolean;
  left: number;
  reason: string | null;
  /** How many answers are left, where that is counted. */
  passLine?: ReactNode;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [kind, setKind] = useState(start.kind);
  const [count, setCount] = useState<number>(start.count);
  const [isVoice, setVoice] = useState(canSpeak);
  const asked = PLAN[kind].slice(0, count);
  const parts = [...new Set(asked)].map((part) => ({
    part,
    times: asked.filter((each) => each === part).length,
  }));

  return (
    <form
      className={styles.setup}
      data-testid="practice-setup"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => startPracticeAction({ prepId, kind, count, isVoice }),
          ({ sessionId }) => router.push(`/prep/practice/${sessionId}/live`),
        );
      }}
    >
      <div className={styles.choices}>
        <fieldset className={styles.who}>
          <legend>Who is asking?</legend>
          {KINDS.map((each) => (
            <label key={each}>
              <input
                type="radio"
                name="kind"
                value={each}
                checked={kind === each}
                onChange={() => setKind(each)}
              />
              <Icon name={KIND_ICON[each]} />
              <span>
                <b>{KIND_LABEL[each]}</b>
                <small className={phone.wide}>{KIND_ABOUT[each]}</small>
              </span>
              <i aria-hidden="true">
                <Icon name="check" size="sm" />
              </i>
            </label>
          ))}
        </fieldset>
        <div className={styles.pair}>
          <fieldset className={styles.count}>
            <legend>How many questions?</legend>
            <div>
              {LENGTHS.map((each) => (
                <label key={each}>
                  <input
                    type="radio"
                    name="count"
                    value={each}
                    checked={count === each}
                    onChange={() => setCount(each)}
                  />
                  <b>{each}</b>
                  <small>{Math.round(each * MINUTES_EACH)} min</small>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className={styles.count}>
            <legend>How will you answer?</legend>
            <div>
              <label>
                <input
                  type="radio"
                  name="how"
                  checked={isVoice}
                  disabled={!canSpeak}
                  onChange={() => setVoice(true)}
                />
                <Icon name="mic" />
                <small>Say it</small>
              </label>
              <label>
                <input
                  type="radio"
                  name="how"
                  checked={!isVoice}
                  onChange={() => setVoice(false)}
                />
                <Icon name="text" />
                <small>Type it</small>
              </label>
            </div>
          </fieldset>
        </div>
      </div>
      <aside className={styles.ahead} data-action-bar>
        <div className={styles.dial}>
          <Dial
            mood="listening"
            seconds={74}
            levels={isVoice ? LEVELS : []}
            range={{ from: 45, to: 120 }}
          >
            <Icon name={isVoice ? 'mic' : 'text'} />
          </Dial>
        </div>
        <h2 className={phone.wide}>
          {ASKER[kind]}, {count} questions
        </h2>
        <p className={phone.wide}>
          {from ? `Taken from your preparation for ${from}.` : 'Picked for the work you do.'}
        </p>
        <ul className={phone.wide} aria-label="What it asks about">
          {parts.map(({ part, times }) => (
            <li key={part}>
              {ASKED_LABEL[part]}
              {times > 1 ? <b>{times}</b> : null}
            </li>
          ))}
        </ul>
        <Problem error={error ?? reason} />
        <Button
          type="submit"
          variant="primary"
          block
          className={styles.start}
          busy={pending}
          disabled={reason !== null}
        >
          Start
        </Button>
        {passLine}
        <p className={styles.small}>
          {isVoice
            ? 'We write down what you say, then delete the sound. Only you see the words.'
            : 'Only you see what you write.'}
          {reason === null && left <= 2 ? ` ${left} left today.` : null}
        </p>
      </aside>
    </form>
  );
}
