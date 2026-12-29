'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  correctWordsAction,
  deleteAnswerAction,
  deletePracticeAction,
  readAgainAction,
} from '@/app/actions/practice';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, ButtonLink, Icon } from '@/components/ui';
import { clock, EASY_PACE, measure, rangeOf } from '../measure';
import { nextPractice, shapeOf } from '../shape';
import { BODY_MAX_CHARS, MAX_SECONDS, type PracticeAnswer, type PracticeSession } from '../types';
import { piecesOf } from './marks';
import { MarkDot, Shape } from './Shape';
import styles from './report.module.css';

const POLL_MS = 2000;

/** How a practice went: the shape of it, the one thing to do next, then answer by answer. */
export function Report({
  session,
  canRead,
}: {
  session: PracticeSession;
  /** It may be read by the AI once more. */
  canRead: boolean;
}) {
  const isReading = session.status === 'reviewing';
  useUntilRead(session.id, isReading);
  const rows = shapeOf(session);
  const next = nextPractice(rows, session.kind);
  const router = useRouter();
  const { pending, error, run } = useRun();
  const isAnyOld = session.answers.some((answer) => answer.review?.isOld);
  const again = new URLSearchParams({ kind: next.kind, count: String(3) });
  const setup = session.prepId ? `/prep/${session.prepId}/practice` : '/prep/practice';
  const main = session.answers.filter((answer) => !answer.isFollowUp);
  const [open, setOpen] = useState(
    () => main.find((answer) => answer.status === 'answered')?.position ?? 1,
  );
  const shown = session.answers.filter((answer) => answer.position === open);
  return (
    <div className={styles.report} data-testid="practice-report">
      <section className={styles.over}>
        <div className={styles.next}>
          <p>{isReading ? 'Reading your answers' : 'Next time'}</p>
          {isReading ? (
            <>
              <h2>What can be counted is already here</h2>
              <p role="status">
                Your words are being read now, one answer after the other. It takes about half a
                minute, and this page fills in by itself.
              </p>
            </>
          ) : (
            <>
              <h2>{next.title}</h2>
              <p>{next.how}</p>
              <ButtonLink href={`${setup}?${again}`} variant="primary">
                Practise that
              </ButtonLink>
            </>
          )}
        </div>
        <div className={styles.shape}>
          <Shape rows={rows} isWaiting={isReading} />
        </div>
      </section>

      {session.status === 'failed' ? (
        <div className={styles.notice} role="status">
          <Icon name="alert" />
          <p>
            <b>We could not read your answers this time.</b> Your words are safe, and what can be
            counted is here.
          </p>
          {canRead ? (
            <Button busy={pending} onClick={() => run(() => readAgainAction(session.id))}>
              Try again
            </Button>
          ) : null}
        </div>
      ) : isAnyOld && canRead && !isReading ? (
        <div className={styles.notice} role="status">
          <Icon name="info" />
          <p>You corrected your words after they were read.</p>
          <Button busy={pending} onClick={() => run(() => readAgainAction(session.id))}>
            Read them again
          </Button>
        </div>
      ) : null}
      <Problem error={error} />

      <section className={styles.answers} aria-label="Your answers">
        <nav aria-label="Questions" className={styles.list}>
          {main.map((answer) => (
            <button
              key={answer.position}
              type="button"
              aria-current={answer.position === open ? 'true' : undefined}
              onClick={() => setOpen(answer.position)}
            >
              <b>{answer.position}</b>
              <span>
                <em>{answer.question}</em>
                <small>
                  {answer.status === 'answered'
                    ? clock(measure(answer).seconds)
                    : answer.status === 'deleted'
                      ? 'Deleted'
                      : 'Skipped'}
                </small>
              </span>
            </button>
          ))}
        </nav>
        <div className={styles.open} key={open}>
          {shown.map((answer) => (
            <OneAnswer
              key={answer.id}
              sessionId={session.id}
              answer={answer}
              earlier={session.earlier.filter(
                (old) =>
                  old.position === answer.position &&
                  old.isFollowUp === answer.isFollowUp &&
                  old.body,
              )}
              isReading={isReading}
              canRead={canRead}
            />
          ))}
        </div>
      </section>

      <footer className={styles.foot}>
        <p>
          <Icon name="lock" size="sm" />
          Only you see this. No sound was kept.
        </p>
        <ConfirmButton
          label="Delete this practice"
          title="Delete this practice?"
          question="Every answer and everything written about it goes for good."
          confirmLabel="Delete it"
          isDestructive
          variant="ghost"
          action={async () => {
            const result = await deletePracticeAction(session.id);
            if (result.ok) router.push('/prep');
            return result;
          }}
        />
      </footer>
    </div>
  );
}

function OneAnswer({
  sessionId,
  answer,
  earlier,
  isReading,
  canRead,
}: {
  sessionId: number;
  answer: PracticeAnswer;
  earlier: PracticeAnswer[];
  isReading: boolean;
  canRead: boolean;
}) {
  const [isEditing, setEditing] = useState(false);
  const { review } = answer;
  const isAnswered = answer.status === 'answered' && answer.body !== null;
  const retry = canRead && !isReading && (
    <ButtonLink href={`/prep/practice/${sessionId}/live?again=${answer.id}`} variant="outline">
      <Icon name="mic" size="sm" />
      {isAnswered ? 'Answer again' : 'Answer it now'}
    </ButtonLink>
  );
  return (
    <article className={styles.one} data-follow={answer.isFollowUp || undefined}>
      {answer.isFollowUp ? <p className={styles.kicker}>They then asked</p> : null}
      <h3>{answer.question}</h3>
      {!isAnswered ? (
        <div className={styles.none}>
          <p>
            {answer.status === 'deleted'
              ? 'You deleted this answer.'
              : 'You skipped this one. It is still a good question to be ready for.'}
          </p>
          {retry}
        </div>
      ) : (
        <>
          {isEditing ? (
            <Correct sessionId={sessionId} answer={answer} onDone={() => setEditing(false)} />
          ) : (
            <Said answer={answer} />
          )}
          <Counted answer={answer} />
          {review && (review.worked || review.change) ? (
            <div className={styles.read} data-old={review.isOld || undefined}>
              {review.worked ? (
                <div>
                  <h4>What worked</h4>
                  <p>{review.worked}</p>
                </div>
              ) : null}
              {review.change ? (
                <div data-main>
                  <h4>Change this first</h4>
                  <p>{review.change}</p>
                </div>
              ) : null}
            </div>
          ) : isReading ? (
            <div className={styles.waiting} aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          ) : null}
          {review && review.stronger.length > 0 ? <Stronger parts={review.stronger} /> : null}
          {review && review.stronger.length === 0 && !answer.isFollowUp && !review.isOld ? (
            <p className={styles.quiet}>
              There were not enough facts here to write a stronger version without making things up.
              Add what you did and what came of it, then answer again.
            </p>
          ) : null}
          {earlier.length > 0 ? <Before now={answer} before={earlier} /> : null}
          {isEditing ? null : (
            <div className={styles.acts}>
              {retry}
              <Button variant="ghost" onClick={() => setEditing(true)}>
                <Icon name="edit" size="sm" />
                Fix the words
              </Button>
              <ConfirmButton
                label="Delete answer"
                title="Delete this answer?"
                question="The words go for good, earlier tries included. The question stays."
                confirmLabel="Delete it"
                isDestructive
                variant="ghost"
                size="md"
                action={() => deleteAnswerAction(sessionId, answer.id)}
              />
            </div>
          )}
        </>
      )}
    </article>
  );
}

/** Their words as they are, with what an interviewer would catch marked in them. */
function Said({ answer }: { answer: PracticeAnswer }) {
  const { review } = answer;
  const pieces = piecesOf(answer.body ?? '', {
    example: review?.example ?? '',
    result: review?.result ?? '',
    isSpoken: answer.isSpoken,
  });
  const has = {
    example: pieces.some((piece) => piece.is === 'example'),
    result: pieces.some((piece) => piece.is === 'result'),
    filler: pieces.some((piece) => piece.isFiller),
  };
  return (
    <figure className={styles.said}>
      <blockquote>
        {pieces.map((piece, index) =>
          piece.is || piece.isFiller ? (
            <mark
              key={index}
              data-is={piece.is ?? undefined}
              data-filler={piece.isFiller || undefined}
            >
              {piece.text}
            </mark>
          ) : (
            <span key={index}>{piece.text}</span>
          ),
        )}
      </blockquote>
      {has.example || has.result || has.filler ? (
        <figcaption>
          {has.example ? <span data-is="example">Your own example</span> : null}
          {has.result ? <span data-is="result">What came of it</span> : null}
          {has.filler ? <span data-is="filler">Filler word</span> : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

function Counted({ answer }: { answer: PracticeAnswer }) {
  const it = measure(answer);
  const range = rangeOf(answer);
  const { review } = answer;
  return (
    <dl className={styles.counted}>
      <div>
        <dt>Length</dt>
        <dd>
          <b>{clock(it.seconds)}</b>
          {it.length === 'good'
            ? 'about right'
            : it.length === 'short'
              ? 'a little short'
              : 'a little long'}
          <Track value={it.seconds} max={MAX_SECONDS} range={range} isGood={it.length === 'good'} />
          <small>
            {clock(range.from)} to {clock(range.to)} suits this question
            {answer.isSpoken ? '' : '. Worked out from your words'}
          </small>
        </dd>
      </div>
      {it.pace !== null ? (
        <div>
          <dt>Pace</dt>
          <dd>
            <b>{it.pace}</b>
            words a minute
            <Track
              value={it.pace - 60}
              max={180}
              range={{ from: EASY_PACE.from - 60, to: EASY_PACE.to - 60 }}
              isGood={it.paceIs === 'easy'}
            />
            <small>
              {EASY_PACE.from} to {EASY_PACE.to} is easy to follow
            </small>
          </dd>
        </div>
      ) : null}
      {it.fillers ? (
        <div>
          <dt>Filler words</dt>
          <dd>
            <b>{it.fillers.total}</b>
            {it.fillers.total === 0 ? 'none we could hear' : `in ${it.words} words`}
            {it.fillers.words.length > 0 ? (
              <span className={styles.words}>
                {it.fillers.words.map(({ word, count }) => (
                  <i key={word}>
                    {word} {count > 1 ? `× ${count}` : ''}
                  </i>
                ))}
              </span>
            ) : null}
            <small>Counted in what was written down, so an “um” can be missed</small>
          </dd>
        </div>
      ) : null}
      {review ? (
        <div className={styles.checks}>
          <dt>It had</dt>
          <dd>
            <span>
              <MarkDot mark={review.answered} />
              An answer to the question
            </span>
            <span>
              <MarkDot mark={review.example ? 'yes' : 'no'} />
              An example of your own
            </span>
            <span>
              <MarkDot mark={review.result ? 'yes' : 'no'} />
              What came of it
            </span>
          </dd>
        </div>
      ) : null}
    </dl>
  );
}

/** Where a figure falls, with the sensible stretch marked. */
function Track({
  value,
  max,
  range,
  isGood,
}: {
  value: number;
  max: number;
  range: { from: number; to: number };
  isGood: boolean;
}) {
  const share = (part: number) =>
    `${Math.round(Math.min(1, Math.max(0, part / max)) * 1000) / 10}%`;
  return (
    <svg className={styles.track} width="100%" height="14" aria-hidden="true">
      <rect y="4" width="100%" height="6" rx="3" />
      <rect
        y="4"
        x={share(range.from)}
        width={share(range.to - range.from)}
        height="6"
        rx="3"
        data-part="good"
      />
      <circle
        cx={share(Math.min(max * 0.98, Math.max(max * 0.02, value)))}
        cy="7"
        r="6"
        data-good={isGood || undefined}
      />
    </svg>
  );
}

/** The better version. Pressing a sentence shows the words of theirs it rests on. */
function Stronger({ parts }: { parts: NonNullable<PracticeAnswer['review']>['stronger'] }) {
  const [open, setOpen] = useState<number | null>(null);
  const part = open === null ? null : parts[open];
  return (
    <section className={styles.stronger}>
      <h4>A stronger version, from your own facts</h4>
      <p className={styles.script}>
        {parts.map((each, index) =>
          each.from === 'link' ? (
            <span key={index}>{each.text} </span>
          ) : (
            <span key={index}>
              <button
                type="button"
                data-from={each.from}
                aria-expanded={open === index}
                onClick={() => setOpen(open === index ? null : index)}
              >
                {each.text}
              </button>{' '}
            </span>
          ),
        )}
      </p>
      <p className={styles.rests} aria-live="polite">
        {part ? (
          <>
            <b>{part.from === 'answer' ? 'You said' : 'Your resume says'}</b> “{part.quote}”
          </>
        ) : (
          'Press an underlined part to see which fact of yours it rests on.'
        )}
      </p>
    </section>
  );
}

function Before({ now, before }: { now: PracticeAnswer; before: PracticeAnswer[] }) {
  const tries = [...before, now];
  return (
    <section className={styles.before}>
      <h4>Your tries at this question</h4>
      <ol>
        {tries.map((each, index) => {
          const it = measure(each);
          return (
            <li key={each.id} data-now={index === tries.length - 1 || undefined}>
              <b>{index === tries.length - 1 ? 'Now' : `Try ${index + 1}`}</b>
              <span>{clock(it.seconds)}</span>
              <span>
                {it.fillers
                  ? `${it.fillers.total} filler ${it.fillers.total === 1 ? 'word' : 'words'}`
                  : `${it.words} words`}
              </span>
              <span>
                {each.review ? (each.review.result ? 'Said what came of it' : 'No result yet') : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Correct({
  sessionId,
  answer,
  onDone,
}: {
  sessionId: number;
  answer: PracticeAnswer;
  onDone: () => void;
}) {
  const { pending, error, run } = useRun();
  const [words, setWords] = useState(answer.body ?? '');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className={styles.correct}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => correctWordsAction(sessionId, answer.id, words), onDone);
      }}
    >
      <label>
        <span>What you really said</span>
        <textarea
          ref={field}
          value={words}
          maxLength={BODY_MAX_CHARS}
          onChange={(event) => setWords(event.target.value)}
        />
      </label>
      <Problem error={error} />
      <div>
        <Button type="submit" variant="primary" busy={pending}>
          Save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Leave it
        </Button>
      </div>
    </form>
  );
}

/** Asks now and then whether it has been read, and shows it when it has. */
function useUntilRead(sessionId: number, isReading: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!isReading) return;
    let isStopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch(`/api/practice/${sessionId}/status`, { cache: 'no-store' });
        if (isStopped) return;
        const { status } = (await response.json()) as { status?: string };
        if (isStopped) return;
        if (status !== 'reviewing') return router.refresh();
      } catch {
        // A dropped request is fine: ask again.
      }
      if (!isStopped) timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      isStopped = true;
      clearTimeout(timer);
    };
  }, [sessionId, isReading, router]);
}
