'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Icon, ProgressRing, SuccessMark } from '@/components/ui';
import { useKept } from './remember';
import styles from './deck.module.css';
import prep from './prep.module.css';

export interface Asked {
  question: string;
  /** What sort of question it is. */
  kind: string;
  /** What to say, and why they ask. */
  answer: ReactNode;
}
/** An answer longer than this loses the room. */
const LONG_SECONDS = 120;

/** "3/9" where it fits in the ring, else the ring's own figure. */
const inRing = (value: number, of: number) => {
  const text = `${value}/${of}`;
  return text.length <= 4 ? text : undefined;
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The questions as a list to look through, and one at a time to answer aloud. */
export function Practise({ questions, storeKey }: { questions: Asked[]; storeKey: string }) {
  const [kept, keep] = useKept(storeKey);
  const [queue, setQueue] = useState<number[] | null>(null);
  const said = (kept?.picked ?? []).filter((it) => it < questions.length);
  const all = questions.map((_, index) => index);

  function start() {
    const left = all.filter((it) => !said.includes(it));
    if (left.length === 0) keep({ picked: [], of: questions.length });
    setQueue(left.length > 0 ? left : all);
  }
  if (queue) {
    const [now] = queue;
    const question = now === undefined ? undefined : questions[now];
    return (
      <div className={styles.deck}>
        <div className={styles.stage}>
          <article className={styles.slide} data-open>
            {question && now !== undefined ? (
              <OneQuestion
                // Asked again, it starts again.
                key={`${now}-${queue.length}`}
                asked={question}
                left={queue.length}
                onSaid={() => {
                  keep({ picked: [...new Set([...said, now])], of: questions.length });
                  setQueue(queue.slice(1));
                }}
                onAgain={() => setQueue([...queue.slice(1), now])}
                onStop={() => setQueue(null)}
              />
            ) : (
              <div className={styles.finished}>
                <SuccessMark size="lg" />
                <h2>You have said all {questions.length} aloud</h2>
                <Button onClick={() => setQueue(null)}>Back to the list</Button>
              </div>
            )}
          </article>
        </div>
      </div>
    );
  }

  const kinds = [...new Set(questions.map((it) => it.kind))];
  return (
    <div className={styles.deck}>
      <div className={styles.invite}>
        <div className={styles.ring}>
          <ProgressRing
            label="Said aloud"
            value={said.length}
            of={questions.length}
            text={inRing(said.length, questions.length)}
          />
        </div>
        <div>
          <h2>Say them aloud</h2>
          <p>One question at a time, with a clock. The answer waits until you ask for it.</p>
        </div>
        <Button variant="primary" onClick={start}>
          {said.length === 0
            ? 'Start practising'
            : said.length < questions.length
              ? 'Carry on'
              : 'Go again'}
        </Button>
      </div>
      {kinds.map((kind) => (
        <section key={kind} className={prep.index}>
          <h2>{kind}</h2>
          {questions.map((asked, index) =>
            asked.kind === kind ? (
              <details key={index} className={prep.question} data-testid="prep-question">
                <summary>
                  <span className={prep.tick} data-said={said.includes(index) || undefined}>
                    {said.includes(index) ? (
                      <>
                        <Icon name="check" size="sm" />
                        <span className="visually-hidden">Said aloud: </span>
                      </>
                    ) : null}
                  </span>
                  <span>{asked.question}</span>
                  <Icon name="down" size="sm" />
                </summary>
                {asked.answer}
              </details>
            ) : null,
          )}
        </section>
      ))}
    </div>
  );
}

function OneQuestion({
  asked,
  left,
  onSaid,
  onAgain,
  onStop,
}: {
  asked: Asked;
  left: number;
  onSaid: () => void;
  onAgain: () => void;
  onStop: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [isTold, setTold] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (isTold) return;
    const began = Date.now() - seconds * 1000;
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 250);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it runs on from where it stood
  }, [isTold]);
  return (
    <div className={styles.now} data-told={isTold || undefined}>
      <div className={styles.nowTop}>
        <span>
          {asked.kind} · {left} left
        </span>
        <span
          className={styles.clock}
          role="timer"
          aria-label="Time so far"
          data-long={seconds >= LONG_SECONDS || undefined}
        >
          {clock(seconds)}
        </span>
      </div>
      <div>
        <h2 ref={title} tabIndex={-1} className={styles.asked}>
          {asked.question}
        </h2>
        {isTold ? <div className={styles.told}>{asked.answer}</div> : null}
      </div>
      <div className={styles.buttons}>
        {isTold ? (
          <>
            <Button variant="primary" onClick={onSaid}>
              Got it
            </Button>
            <Button onClick={onAgain}>Again later</Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => setTold(true)}>
            Show what to say
          </Button>
        )}
        <Button variant="ghost" onClick={onStop}>
          Stop
        </Button>
      </div>
    </div>
  );
}

/** How much of a pack has been said aloud here. Nothing until the first one. */
export function SaidRing({ storeKey }: { storeKey: string }) {
  const [kept] = useKept(storeKey);
  if (!kept || kept.picked.length === 0 || kept.of === 0) return null;
  return (
    <ProgressRing
      label="Questions said aloud"
      value={kept.picked.length}
      of={kept.of}
      text={inRing(kept.picked.length, kept.of)}
      tone="green"
    />
  );
}
