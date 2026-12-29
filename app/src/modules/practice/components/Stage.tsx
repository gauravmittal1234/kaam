'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { finishPracticeAction, skipQuestionAction } from '@/app/actions/practice';
import { ConfirmButton, reach } from '@/components/forms';
import { Button, Icon } from '@/components/ui';
import {
  Listen,
  useRecorder,
  type Recording,
  type RecordProblem,
} from '@/modules/spoken/components';
import { clock, countWords } from '../measure';
import { currentTurn, type StageView, type Turn } from '../stage';
import { ASKER, MAX_SECONDS, TYPED_MAX_CHARS, type Note } from '../types';
import { Dial } from './Dial';
import styles from './stage.module.css';

const PROBLEMS: Record<RecordProblem, string> = {
  refused: 'Your browser keeps the microphone off for this site. Allow it, or type your answer.',
  no_microphone: 'No microphone was found. Plug one in, or type your answer.',
  busy: 'Another app is using the microphone. Close it, or type your answer.',
  stopped: 'The recording broke off. Say it again, or type your answer.',
  silent: 'We could not hear anything. Check your microphone, or type your answer.',
  short: 'That was too short to use. Press, talk, then stop.',
};
const NOTE_FROM: Record<Note['from'], string> = {
  prep: 'From your preparation',
  resume: 'From your resume',
  shape: 'A shape for the answer',
};
const USUAL_PACE = 140;
const VOICE_KEY = 'practice.reads-aloud';

const never = () => () => undefined;
const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** The browser's own voice, only when asked for. Remembered on this device. */
function useReadAloud() {
  const isThere = useSyncExternalStore(never, canSpeak, () => false);
  const [isOn, setOn] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only this browser knows it
      setOn(window.localStorage.getItem(VOICE_KEY) === 'on');
    } catch {
      // Storage is switched off: it starts silent each time.
    }
    return () => {
      if (canSpeak()) window.speechSynthesis.cancel();
    };
  }, []);
  const say = useCallback((text: string) => {
    if (!canSpeak()) return;
    window.speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = 'en-IN';
    window.speechSynthesis.speak(words);
  }, []);
  const hush = useCallback(() => {
    if (canSpeak()) window.speechSynthesis.cancel();
  }, []);
  const toggle = (question: string | null) => {
    const next = !isOn;
    setOn(next);
    try {
      window.localStorage.setItem(VOICE_KEY, next ? 'on' : 'off');
    } catch {
      // Not remembered, that is all.
    }
    if (next && question) say(question);
    else hush();
  };
  return { isThere, isOn, say, hush, toggle };
}

/** Practise one question at a time, with nothing else on the screen. */
export function Stage({ view, again }: { view: StageView; again?: number }) {
  const router = useRouter();
  const [stage, setStage] = useState(view);
  const reader = useReadAloud();
  const retried = again === undefined ? null : (stage.turns.find(({ id }) => id === again) ?? null);
  const turn = retried ?? currentTurn(stage);
  const back = `/prep/practice/${view.id}`;
  const { isOn, say } = reader;
  const question = turn?.question ?? null;
  useEffect(() => {
    if (isOn && question) say(question);
  }, [isOn, question, say]);

  return (
    <div className={styles.stage} data-testid="practice-stage">
      <header className={styles.bar}>
        <Progress stage={stage} turn={turn} isRetry={retried !== null} />
        <div className={styles.tools}>
          {reader.isThere ? (
            <button
              type="button"
              className={styles.tool}
              aria-pressed={reader.isOn}
              onClick={() => reader.toggle(question)}
            >
              <Icon name="chat" size="sm" />
              Read aloud
            </button>
          ) : null}
          {retried ? (
            <button type="button" className={styles.tool} onClick={() => router.push(back)}>
              <Icon name="x" size="sm" />
              Cancel
            </button>
          ) : turn ? (
            <div className={styles.end}>
              <ConfirmButton
                label="End"
                title="End the practice here?"
                question="You get your report for the answers you gave. The rest counts as skipped."
                confirmLabel="End it"
                keepLabel="Carry on"
                variant="ghost"
                action={() =>
                  finishPracticeAction(view.id).then((result) => {
                    if (result.ok) router.push(result.isKept ? back : '/prep');
                    return result;
                  })
                }
              />
            </div>
          ) : null}
        </div>
      </header>
      {turn ? (
        <Asking
          key={turn.id}
          sessionId={view.id}
          turn={turn}
          asker={ASKER[stage.kind]}
          isVoice={stage.isVoice}
          canSkip={!retried}
          onRecord={reader.hush}
          onMoved={(next) => {
            if (retried) router.push(back);
            else setStage(next);
          }}
        />
      ) : (
        <Finished sessionId={view.id} back={back} />
      )}
    </div>
  );
}

function Progress({
  stage,
  turn,
  isRetry,
}: {
  stage: StageView;
  turn: Turn | null;
  isRetry: boolean;
}) {
  const position = turn?.position ?? stage.of;
  const label = isRetry
    ? 'Answering again'
    : turn
      ? `Question ${position} of ${stage.of}`
      : 'All done';
  return (
    <div className={styles.progress}>
      <strong>{label}</strong>
      {isRetry ? null : (
        <span className={styles.pips} aria-hidden="true">
          {Array.from({ length: stage.of }, (_, index) => (
            <i
              key={index}
              data-state={
                !turn || index + 1 < position ? 'done' : index + 1 === position ? 'now' : 'next'
              }
            />
          ))}
        </span>
      )}
    </div>
  );
}

function Asking({
  sessionId,
  turn,
  asker,
  isVoice,
  canSkip,
  onRecord,
  onMoved,
}: {
  sessionId: number;
  turn: Turn;
  asker: string;
  isVoice: boolean;
  canSkip: boolean;
  onRecord: () => void;
  onMoved: (stage: StageView) => void;
}) {
  const [isTyping, setTyping] = useState(!isVoice);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [typed, setTyped] = useState('');
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isPeeking, setPeeking] = useState(false);
  const recorder = useRecorder(setRecording, MAX_SECONDS);
  const heading = useRef<HTMLHeadingElement>(null);
  const notesId = useId();
  const { live } = recorder;
  const canRecord = recorder.format !== '';
  const isTyped = isTyping || !canRecord;

  // The new question is what the keyboard and a screen reader come to.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const url = recording?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [recording]);

  async function send() {
    if (isSending) return;
    setProblem(null);
    setSending(true);
    const form = new FormData();
    if (isTyped) form.set('typed', typed);
    else if (recording) {
      form.set('sound', recording.blob, 'answer');
      form.set('seconds', recording.seconds.toFixed(1));
    }
    try {
      const response = await fetch(`/api/practice/${sessionId}/answers/${turn.id}`, {
        method: 'POST',
        body: form,
      });
      const body = (await response.json()) as StageView & { error?: { message?: string } };
      if (!response.ok) {
        setProblem(body.error?.message ?? 'That did not work. Try again.');
        setSending(false);
        return;
      }
      onMoved(body);
    } catch {
      setProblem('We could not reach Rolish. Your answer is still here. Try again.');
      setSending(false);
    }
  }
  async function skip() {
    setSending(true);
    const result = await reach(() => skipQuestionAction(sessionId, turn.id));
    if (result.ok) return onMoved(result.stage);
    setProblem(result.error);
    setSending(false);
  }
  const startOver = () => {
    setRecording(null);
    setProblem(null);
    recorder.clear();
  };

  const words = countWords(typed);
  const wouldTake = Math.round((words / USUAL_PACE) * 60);
  const seconds = isTyped ? wouldTake : (live?.seconds ?? recording?.seconds ?? 0);
  const shownProblem = problem ?? (recorder.problem ? PROBLEMS[recorder.problem] : null);
  const hasAnswer = isTyped ? typed.trim() !== '' : recording !== null;
  const isBefore = !isTyped && !live && !recording && !isSending;

  return (
    <main id="main" tabIndex={-1} className={styles.main} data-peek={isPeeking || undefined}>
      <section className={styles.ask}>
        <p className={styles.asker}>
          {asker}
          {turn.isFollowUp ? <span>Follow-up</span> : null}
        </p>
        <h1 ref={heading} tabIndex={-1} data-long={turn.question.length > 120 || undefined}>
          {turn.question}
        </h1>
        <p className={styles.aim}>
          <i aria-hidden="true" />
          Aim for {clock(turn.range.from)} to {clock(turn.range.to)}
        </p>
      </section>

      <section className={styles.reply} aria-label="Your answer">
        {isTyped ? (
          <div className={styles.typing}>
            <label className="visually-hidden" htmlFor={`${notesId}t`}>
              Your answer
            </label>
            <textarea
              id={`${notesId}t`}
              value={typed}
              rows={8}
              maxLength={TYPED_MAX_CHARS}
              placeholder="Type it the way you would say it."
              onChange={(event) => setTyped(event.target.value)}
            />
            <p>
              <span>{words === 1 ? '1 word' : `${words} words`}</span>
              <span>About {clock(wouldTake)} said aloud</span>
            </p>
            <Gauge seconds={wouldTake} range={turn.range} />
          </div>
        ) : (
          <Dial
            mood={isSending ? 'thinking' : live ? 'listening' : recording ? 'done' : 'waiting'}
            seconds={seconds}
            levels={live?.levels ?? []}
            range={turn.range}
          >
            {isSending ? (
              <p role="status" className={styles.writing}>
                Writing down what you said
              </p>
            ) : live ? (
              <button type="button" className={styles.stop} onClick={recorder.stop}>
                <span role="timer">{clock(live.seconds)}</span>
                <b>
                  <i aria-hidden="true" />
                  Stop
                </b>
              </button>
            ) : recording ? (
              <p className={styles.took}>
                <span>{clock(recording.seconds)}</span>
                <b>
                  {recording.seconds < turn.range.from
                    ? 'A little short'
                    : recording.seconds > turn.range.to
                      ? 'A little long'
                      : 'Good length'}
                </b>
              </p>
            ) : (
              <button
                type="button"
                className={styles.talk}
                aria-busy={recorder.isAsking || undefined}
                onClick={() => {
                  setProblem(null);
                  onRecord();
                  void recorder.start();
                }}
              >
                <Icon name="mic" />
                {recorder.isAsking ? 'Allow the microphone' : 'Answer'}
              </button>
            )}
          </Dial>
        )}
        {!isTyped && recording && !isSending ? (
          <div className={styles.player}>
            <Listen recording={recording} />
          </div>
        ) : null}
        <p role="alert" className={styles.problem} hidden={!shownProblem}>
          <Icon name="alert" size="sm" />
          {shownProblem}
        </p>
        {canRecord && !live && !isSending ? (
          <button
            type="button"
            className={styles.swap}
            onClick={() => {
              startOver();
              setTyping(!isTyped);
            }}
          >
            {isTyped ? 'Say it instead' : 'Type it instead'}
          </button>
        ) : null}
      </section>

      <footer className={styles.foot} data-action-bar>
        <button
          type="button"
          className={styles.peek}
          aria-expanded={isPeeking}
          aria-controls={notesId}
          hidden={turn.notes.length === 0}
          onClick={() => setPeeking(!isPeeking)}
        >
          <Icon name="eye" size="sm" />
          {isPeeking ? 'Hide notes' : 'Peek at your notes'}
        </button>
        <span />
        {hasAnswer && !isTyped ? (
          <button type="button" className={styles.second} disabled={isSending} onClick={startOver}>
            Say it again
          </button>
        ) : canSkip && !live ? (
          <button type="button" className={styles.second} disabled={isSending} onClick={skip}>
            Skip
          </button>
        ) : null}
        {isBefore || live ? null : (
          <Button
            variant="primary"
            className={styles.next}
            busy={isSending}
            disabled={!hasAnswer}
            onClick={send}
          >
            {canSkip ? 'Next' : 'Use this answer'}
          </Button>
        )}
      </footer>

      <aside id={notesId} className={styles.notes} hidden={!isPeeking} aria-label="Your notes">
        <h2>Your notes</h2>
        {(['prep', 'shape', 'resume'] as const).map((from) => {
          const lines = turn.notes.filter((note) => note.from === from);
          if (lines.length === 0) return null;
          const List = from === 'shape' ? 'ol' : 'ul';
          return (
            <div key={from}>
              <h3>{NOTE_FROM[from]}</h3>
              <List>
                {lines.map((note, index) => (
                  <li key={index}>{note.text}</li>
                ))}
              </List>
            </div>
          );
        })}
      </aside>
    </main>
  );
}

/** The same sensible length as on the dial, for words that are typed. */
function Gauge({ seconds, range }: { seconds: number; range: { from: number; to: number } }) {
  const share = (value: number) =>
    `${Math.round((Math.min(value, MAX_SECONDS) / MAX_SECONDS) * 1000) / 10}%`;
  return (
    <svg className={styles.gauge} width="100%" height="10" aria-hidden="true">
      <rect width="100%" height="10" rx="5" />
      <rect
        x={share(range.from)}
        width={share(range.to - range.from)}
        height="10"
        rx="5"
        data-part="goal"
      />
      <circle cx={share(Math.max(5, seconds))} cy="5" r="5" data-part="now" />
    </svg>
  );
}

function Finished({ sessionId, back }: { sessionId: number; back: string }) {
  const router = useRouter();
  const [isGoing, setGoing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <main id="main" tabIndex={-1} className={styles.finished}>
      <Dial mood="done" seconds={MAX_SECONDS} levels={[]} range={{ from: 0, to: MAX_SECONDS }}>
        <Icon name="check" />
      </Dial>
      <h1 ref={heading} tabIndex={-1}>
        That was my last question
      </h1>
      <p>Your answers are read next. It takes about half a minute.</p>
      <Button
        variant="primary"
        className={styles.next}
        busy={isGoing}
        onClick={async () => {
          setGoing(true);
          const result = await reach(() => finishPracticeAction(sessionId));
          if (result.ok) return router.push(result.isKept ? back : '/prep');
          setProblem(result.error);
          setGoing(false);
        }}
      >
        See how it went
      </Button>
      <p role="alert" className={styles.problem} hidden={!problem}>
        {problem}
      </p>
    </main>
  );
}
