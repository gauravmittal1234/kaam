'use client';

import type { ReactNode } from 'react';
import { Icon } from '@/components/ui';
import { useKept } from './remember';
import styles from './prep.module.css';

const MOST = 2;

export interface ToAsk {
  question: string;
  /** Who it is for. */
  to: string;
  about: ReactNode;
}

/** Questions to ask them: pick two, and they stand on a card to take along. */
export function AskPicks({ questions, storeKey }: { questions: ToAsk[]; storeKey: string }) {
  const [kept, keep] = useKept(storeKey);
  const picked = (kept?.picked ?? []).filter((it) => it < questions.length);
  const toggle = (index: number) =>
    keep({
      // A third takes the place of the first.
      picked: picked.includes(index)
        ? picked.filter((it) => it !== index)
        : [...picked, index].slice(-MOST),
      of: questions.length,
    });
  return (
    <div className={styles.picks}>
      <ul className={styles.asks} role="list">
        {questions.map((asked, index) => {
          const isPicked = picked.includes(index);
          return (
            <li key={index} data-picked={isPicked || undefined}>
              <p className={styles.askTo}>For the {asked.to}</p>
              <p className={styles.askText} data-testid="prep-ask">
                {asked.question}
              </p>
              {asked.about}
              <button
                type="button"
                className={styles.take}
                aria-pressed={isPicked}
                onClick={() => toggle(index)}
              >
                <Icon name={isPicked ? 'check' : 'plus'} size="sm" />
                {isPicked ? 'On your card' : 'Take this one'}
              </button>
            </li>
          );
        })}
      </ul>
      <aside className={styles.pocket} aria-label="Your card">
        <h2>Ask these two</h2>
        <ol>
          {[0, 1].map((place) => {
            const index = picked[place];
            const asked = index === undefined ? undefined : questions[index];
            return (
              <li key={place} data-empty={asked ? undefined : ''}>
                {asked ? asked.question : 'Pick one from the list'}
              </li>
            );
          })}
        </ol>
      </aside>
    </div>
  );
}
