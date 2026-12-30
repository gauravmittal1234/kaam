'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { startPracticeAction } from '@/app/actions/practice';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon } from '@/components/ui';
import type { BankQuestion } from '../bank';
import { ASKED_LABEL, QUESTION_KINDS, type AskedKind } from '../types';
import phone from '@/components/ui/phone.module.css';
import styles from './places.module.css';

const PHONE = '(max-width: 640px)';
const isOnPhone = () => window.matchMedia(PHONE).matches;
const watchPhone = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Questions by kind. Each opens to what they listen for and a shape, and can be practised alone. */
export function Bank({
  questions,
  asked,
  canSpeak,
  forWork,
}: {
  questions: BankQuestion[];
  /** How often each was practised, by its key. */
  asked: Record<string, number>;
  canSpeak: boolean;
  /** "product managers" where we know the work they look for. */
  forWork: string | null;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const kinds = QUESTION_KINDS.filter((kind) => questions.some((each) => each.kind === kind));
  // The fullest one is open first.
  const [first] = useState<AskedKind>(() => {
    const count = (of: AskedKind) => questions.filter((each) => each.kind === of).length;
    return [...kinds].sort((a, b) => count(b) - count(a))[0] ?? 'intro';
  });
  const [kind, setKind] = useState<AskedKind>(first);
  // With room the first one shows what is inside. On a phone the questions come first.
  const isPhone = useSyncExternalStore(watchPhone, isOnPhone, () => false);
  const [pressed, setOpen] = useState<string | null | undefined>(undefined);
  const open =
    pressed === undefined && !isPhone
      ? (questions.find((each) => each.kind === kind)?.key ?? null)
      : pressed;
  const [starting, setStarting] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  // On a phone the kinds run off the side: the chosen one is brought into view.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row.current && chosen) {
      row.current.scrollLeft = chosen.offsetLeft - row.current.offsetLeft - 16;
    }
  }, [kind]);
  const shown = questions.filter((each) => each.kind === kind);
  return (
    <section className={styles.bank} data-testid="question-bank">
      <header>
        <h2>Question bank</h2>
        <p className={phone.wide}>
          {questions.length} questions {forWork ? `for ${forWork}` : 'they ask in most interviews'}
        </p>
      </header>
      <div ref={row} className={styles.kinds} role="group" aria-label="Kind of question">
        {kinds.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === kind}
            onClick={() => {
              setKind(each);
              setOpen(undefined);
            }}
          >
            {ASKED_LABEL[each]}
          </button>
        ))}
      </div>
      <Problem error={error} />
      <ul>
        {shown.map((each) => {
          const times = asked[each.key] ?? 0;
          const isOpen = open === each.key;
          return (
            <li key={each.key} data-open={isOpen || undefined}>
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : each.key)}
                >
                  <span>{each.question}</span>
                  {times > 0 ? (
                    <small>
                      <Icon name="check" size="sm" />
                      Practised{times > 1 ? ` ${times} times` : ''}
                    </small>
                  ) : null}
                  <Icon name="down" size="sm" />
                </button>
              </h3>
              {isOpen ? (
                <div className={styles.answer}>
                  <p>
                    <b>They listen for</b>
                    {each.listens}
                  </p>
                  <ol>
                    {each.shape.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  <Button
                    size="sm"
                    busy={pending && starting === each.key}
                    onClick={() => {
                      setStarting(each.key);
                      run(
                        () =>
                          startPracticeAction({
                            kind: 'mixed',
                            count: 1,
                            isVoice: canSpeak,
                            questionKey: each.key,
                          }),
                        ({ sessionId }) => router.push(`/prep/practice/${sessionId}/live`),
                      );
                    }}
                  >
                    <Icon name="mic" size="sm" />
                    Practise this one
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
