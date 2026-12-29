'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ButtonLink, Icon, ProgressStrip, TextAreaField } from '@/components/ui';
import { MAX_SECONDS, QUESTIONS, TYPED_MAX_CHARS, type QuestionId } from '../questions';
import { Bars } from './Bars';
import { Listen, clock } from './Listen';
import styles from './tell.module.css';
import { useRecorder, type RecordProblem, type Recording } from './use-recorder';

type Answer = { kind: 'sound'; recording: Recording } | { kind: 'typed'; text: string };
type Answers = Partial<Record<QuestionId, Answer>>;
type Step = 'intro' | number | 'last';

const PROBLEMS: Record<RecordProblem, string> = {
  refused:
    'Your browser is keeping the microphone off. Allow it for this site and try again, or type this answer.',
  no_microphone: 'We could not find a microphone. Plug one in and try again, or type this answer.',
  busy: 'Another app is using the microphone. Close it and try again, or type this answer.',
  stopped: 'The recording broke off. Record it again, or type this answer.',
  silent:
    'We could not hear anything. Check that your microphone is on, then record again, or type this answer.',
  short: 'That was too short to use. Press, talk, then press Stop.',
};

const hasAnswer = (answer: Answer | undefined) =>
  answer !== undefined && (answer.kind === 'sound' || answer.text.trim() !== '');

/** How loud the example is. Drawn, never played. */
const EXAMPLE_LEVELS = [2, 4, 7, 5, 9, 6, 3, 5, 8, 10, 7, 4, 6, 9, 5, 3, 6, 8, 4, 2, 5, 7, 9, 6, 3];

/** What it does, shown once: loose words go in, a line for a profile comes out. */
function Example() {
  return (
    <figure className={styles.example}>
      <figcaption>An example</figcaption>
      <div className={styles.said}>
        <span>You say</span>
        <svg viewBox="0 0 150 24" aria-hidden="true">
          {EXAMPLE_LEVELS.map((level, at) => (
            <rect key={at} x={at * 6} y={12 - level} width="3" height={level * 2} rx="1.5" />
          ))}
        </svg>
        <p lang="hi-Latn">
          “Pehle refund mein nine days lagte the. Maine process change kiya, ab two days.”
        </p>
      </div>
      <Icon name="down" />
      <div className={styles.became}>
        <span>Your profile says</span>
        <p>Cut refund time from nine days to two by changing the process.</p>
        <span className={styles.checked}>
          <Icon name="check" size="sm" />
          You check it first
        </span>
      </div>
    </figure>
  );
}

/** Where the answers go and when they are gone. One sentence, before anything is sent. */
function Privacy({ isTypedOnly = false }: { isTypedOnly?: boolean }) {
  return (
    <p className={styles.privacy}>
      <Icon name="lock" size="sm" />
      {isTypedOnly ? (
        <span>
          Your answers go to Anthropic, whose AI drafts the lines, and we delete them once you
          confirm, within a day at most.
        </span>
      ) : (
        <span>
          Google writes your recordings down and Anthropic’s AI drafts the lines; we delete the
          sound as soon as it is written down, within an hour at most, and the words once you
          confirm, within a day at most.
        </span>
      )}
    </p>
  );
}

/** Five questions, one at a time. Nothing leaves this page until "Write it up" is pressed. */
export function TellIt({ setsLeft, back }: { setsLeft: number; back: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('intro');
  const [answers, setAnswers] = useState<Answers>({});
  /** From the last look, one answer is changed and then the look comes back. */
  const [isChanging, setChanging] = useState(false);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The same answers sent twice are one set to the server. Other answers are another. */
  const clientKey = useRef<string | null>(null);
  const isSent = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<Step>('intro');
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    title.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const count = QUESTIONS.filter(({ id }) => hasAnswer(answers[id])).length;
  useEffect(() => {
    if (count === 0) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!isSent.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [count]);

  function answer(id: QuestionId, given: Answer | undefined) {
    clientKey.current = null;
    setError(null);
    const before = answers[id];
    if (before?.kind === 'sound') URL.revokeObjectURL(before.recording.url);
    setAnswers((all) => ({ ...all, [id]: given }));
  }
  function next(from: number) {
    if (isChanging || from === QUESTIONS.length - 1) {
      setChanging(false);
      setStep('last');
    } else setStep(from + 1);
  }

  async function send() {
    setSending(true);
    setError(null);
    clientKey.current ??= crypto.randomUUID();
    try {
      const body = new FormData();
      body.set('clientKey', clientKey.current);
      for (const { id } of QUESTIONS) {
        const given = answers[id];
        if (!given || !hasAnswer(given)) continue;
        if (given.kind === 'typed') body.set(`typed.${id}`, given.text);
        else {
          body.set(`sound.${id}`, given.recording.blob, id);
          body.set(`seconds.${id}`, given.recording.seconds.toFixed(1));
        }
      }
      const response = await fetch('/api/profile/spoken', { method: 'POST', body });
      if (!response.ok) {
        const said = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(said?.error ?? 'That did not work. Your answers are still here. Try again.');
        setSending(false);
        return;
      }
      // The next screen comes from the server; the button stays busy until it is there.
      isSent.current = true;
      router.refresh();
    } catch {
      setError(
        'We could not reach Rolish. Your answers are still on this page: check your connection and press again.',
      );
      setSending(false);
    }
  }

  if (step === 'intro') {
    return (
      <div className={`${styles.page} ${styles.wide}`}>
        <div className={styles.intro}>
          <span className={styles.badge} aria-hidden="true">
            <Icon name="mic" />
          </span>
          <h1 ref={title} tabIndex={-1}>
            Tell it, do not type it
          </h1>
          <p className={styles.lead}>
            Answer five questions out loud. We turn what you say into profile lines, and you check
            every one.
          </p>
          <p className={styles.languages}>
            Speak English, Hindi or a mix. Your profile is written in English.
          </p>
          {setsLeft > 0 ? (
            <>
              <div className={styles.go}>
                <Button variant="primary" onClick={() => setStep(0)}>
                  Start
                </Button>
                <ButtonLink href={back} variant="ghost">
                  Not now
                </ButtonLink>
              </div>
              <Privacy />
            </>
          ) : (
            <div className={styles.go}>
              <p className={styles.trouble}>
                You have done this a few times today. Try again tomorrow, or fill it in by hand.
              </p>
              <ButtonLink href={back} variant="primary">
                Go back
              </ButtonLink>
            </div>
          )}
        </div>
        <Example />
        <section className={styles.asked} aria-labelledby="asked">
          <h2 id="asked">The five questions</h2>
          <ol className={styles.five}>
            {QUESTIONS.map(({ id, ask }) => (
              <li key={id}>{ask}</li>
            ))}
          </ol>
        </section>
      </div>
    );
  }

  if (step === 'last') {
    const isTypedOnly = !QUESTIONS.some(({ id }) => answers[id]?.kind === 'sound');
    return (
      <div className={styles.page}>
        <div className={styles.question} key="last">
          <h1 ref={title} tabIndex={-1}>
            {count === 0 ? 'Nothing to write up yet' : 'Ready to write it up?'}
          </h1>
          <ul className={styles.answers}>
            {QUESTIONS.map(({ id, short }, at) => {
              const given = answers[id];
              const isThere = hasAnswer(given);
              return (
                <li key={id} data-there={isThere || undefined}>
                  <span className={styles.mark} aria-hidden="true">
                    {isThere ? <Icon name="check" size="sm" /> : at + 1}
                  </span>
                  <span className={styles.what}>
                    <b>{short}</b>
                    <small>
                      {!given || !isThere
                        ? 'Skipped'
                        : given.kind === 'sound'
                          ? `Recorded, ${clock(given.recording.seconds)}`
                          : given.text.trim()}
                    </small>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={isSending}
                    aria-label={`${isThere ? 'Change' : 'Answer'}: ${short}`}
                    onClick={() => {
                      setChanging(true);
                      setStep(at);
                    }}
                  >
                    {isThere ? 'Change' : 'Answer'}
                  </Button>
                </li>
              );
            })}
          </ul>
          {count > 0 ? <Privacy isTypedOnly={isTypedOnly} /> : null}
        </div>
        <Foot error={error}>
          <Button
            variant="ghost"
            disabled={isSending}
            onClick={() => setStep(QUESTIONS.length - 1)}
          >
            Back
          </Button>
          {count > 0 ? (
            <Button variant="primary" busy={isSending} className={styles.next} onClick={send}>
              {isSending ? 'Sending' : 'Write it up'}
            </Button>
          ) : (
            <ButtonLink href="/onboarding/manual" className={styles.next}>
              Fill it in myself
            </ButtonLink>
          )}
        </Foot>
      </div>
    );
  }

  const question = QUESTIONS[step] as (typeof QUESTIONS)[number];
  return (
    <Ask
      key={question.id}
      step={step}
      answer={answers[question.id]}
      titleRef={title}
      isChanging={isChanging}
      onAnswer={(given) => answer(question.id, given)}
      onBack={() => {
        setChanging(false);
        setStep(isChanging ? 'last' : step === 0 ? 'intro' : step - 1);
      }}
      onNext={() => next(step)}
    />
  );
}

function Foot({ error, children }: { error?: string | null; children: ReactNode }) {
  return (
    <div className={styles.foot} data-action-bar>
      {error ? (
        <p role="alert" className={styles.trouble}>
          {error}
        </p>
      ) : null}
      {children}
    </div>
  );
}

function Ask({
  step,
  answer,
  titleRef,
  isChanging,
  onAnswer,
  onBack,
  onNext,
}: {
  step: number;
  answer: Answer | undefined;
  titleRef: React.Ref<HTMLHeadingElement>;
  isChanging: boolean;
  onAnswer: (answer: Answer | undefined) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const question = QUESTIONS[step] as (typeof QUESTIONS)[number];
  const recorder = useRecorder((recording) => onAnswer({ kind: 'sound', recording }));
  const [wantsTyping, setTyping] = useState(answer?.kind === 'typed');
  const cannotRecord = recorder.format === '';
  const isTyping = cannotRecord || wantsTyping;
  const { live } = recorder;
  const left = live ? MAX_SECONDS - live.seconds : MAX_SECONDS;
  const isAnswered = hasAnswer(answer);

  let body: ReactNode;
  if (isTyping) {
    body = (
      <div className={styles.typing}>
        {cannotRecord ? (
          <p className={styles.note}>
            This browser cannot record here. Type your answers instead; they are read the same way.
          </p>
        ) : null}
        <TextAreaField
          label="Your answer"
          name={`answer-${question.id}`}
          rows={6}
          maxLength={TYPED_MAX_CHARS}
          value={answer?.kind === 'typed' ? answer.text : ''}
          onChange={(event) => onAnswer({ kind: 'typed', text: event.target.value })}
          hint="Write the way you talk. English, Hindi or a mix."
        />
        {cannotRecord ? null : (
          <Button
            variant="ghost"
            onClick={() => {
              setTyping(false);
              onAnswer(undefined);
            }}
          >
            <Icon name="mic" size="sm" />
            Record it instead
          </Button>
        )}
      </div>
    );
  } else if (live) {
    body = (
      <div className={styles.stage} data-live>
        <Bars levels={live.levels} />
        <p className={styles.timer}>
          <span role="timer" aria-label="Recorded so far">
            {clock(live.seconds)}
          </span>
          <small>of {clock(MAX_SECONDS)}</small>
        </p>
        <button type="button" className={styles.mic} data-live onClick={recorder.stop}>
          <span className={styles.stop} aria-hidden="true" />
          <span className="visually-hidden">Stop</span>
        </button>
        <p className={styles.under} role="status">
          {left <= 15 ? 'A few seconds left' : 'Listening. Press to stop.'}
        </p>
      </div>
    );
  } else if (answer?.kind === 'sound') {
    body = (
      <div className={styles.stage}>
        <Listen key={answer.recording.url} recording={answer.recording} />
        <div className={styles.ways}>
          <Button onClick={recorder.start} busy={recorder.isAsking}>
            <Icon name="mic" size="sm" />
            Record again
          </Button>
          <Button variant="ghost" onClick={() => onAnswer(undefined)}>
            <Icon name="trash" size="sm" />
            Delete it
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className={styles.stage}>
        <button
          type="button"
          className={styles.mic}
          disabled={recorder.format === null}
          aria-disabled={recorder.isAsking || undefined}
          onClick={recorder.start}
        >
          <Icon name="mic" />
          <span className="visually-hidden">Record your answer</span>
        </button>
        <p className={styles.under}>
          {recorder.isAsking
            ? 'Allow the microphone in your browser'
            : `Press and talk, up to ${MAX_SECONDS} seconds`}
        </p>
        <Button variant="ghost" onClick={() => setTyping(true)}>
          Type it instead
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <ProgressStrip
        label={`Question ${step + 1} of ${QUESTIONS.length}`}
        value={step + 1}
        of={QUESTIONS.length}
        isLabelShown
      />
      <div className={styles.question}>
        <h1 ref={titleRef} tabIndex={-1}>
          {question.ask}
        </h1>
        <p className={styles.hint}>{question.hint}</p>
        {recorder.problem && !isTyping ? (
          <p role="alert" className={styles.trouble}>
            {PROBLEMS[recorder.problem]}
          </p>
        ) : null}
        {body}
      </div>
      {live ? null : (
        <Foot>
          <Button variant="ghost" onClick={onBack}>
            Back
          </Button>
          <Button
            variant={isAnswered ? 'primary' : 'outline'}
            className={styles.next}
            onClick={onNext}
          >
            {isChanging ? 'Done' : isAnswered ? 'Next' : 'Skip'}
          </Button>
        </Foot>
      )}
    </div>
  );
}
