'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { asksAtHandAction } from '@/app/actions/notetaker';
import { Button, ButtonLink, Icon } from '@/components/ui';
import type { StartProblem } from '../../recording/engine';
import { recording, type Notice, type Snapshot } from '../../recording/controller';
import { clockOf, PROBLEM } from './use-recording';
import styles from './record.module.css';

const NOTICE: Record<Notice, (now: Snapshot) => string> = {
  sharing_ended: () =>
    'Sharing the call has stopped, so the recording is paused. Is the interview over?',
  mic_ended: () => 'Your microphone went away, so the recording is paused.',
  mic_muted: () =>
    'Your microphone is switched off on this device. Your side is not being recorded.',
  no_call_sound: () =>
    'No sound from the call yet. If somebody is speaking, this is the wrong tab, or the switch for sound was off. Share the call again.',
  no_voice: ({ setting }) =>
    setting === 'room'
      ? 'Nothing heard yet. Put the device nearer, with nothing over its microphone.'
      : 'We have not heard you yet. Say a few words. If the line stays flat, check which microphone your browser uses.',
  device_full: () =>
    'This device is out of space. The recording goes on, but keep this page open until everything is sent.',
  signed_out: () =>
    'You are signed out. The recording goes on and is kept here. Sign in again in another tab to send it.',
  offline: () =>
    'No connection. The recording goes on and is kept on this device until it is back.',
  near_limit: () => 'Four hours is the most one recording can hold. It ends by itself soon.',
};

/** One line on what is wrong, and the button that puts it right. */
export function NoticeLine({ now }: { now: Snapshot }) {
  const [problem, setProblem] = useState<StartProblem | null>(null);
  const [isBusy, setBusy] = useState(false);
  const { notice } = now;
  if (!notice) return null;
  const again = (what: 'call' | 'microphone') => async () => {
    setBusy(true);
    setProblem(await recording().replace(what));
    setBusy(false);
  };
  const fix: 'call' | 'microphone' | null =
    notice === 'sharing_ended' || notice === 'no_call_sound'
      ? 'call'
      : notice === 'mic_ended'
        ? 'microphone'
        : null;
  const isSerious = !['offline', 'near_limit', 'device_full'].includes(notice);
  return (
    <div className={styles.alert} data-serious={isSerious || undefined} data-notice={notice}>
      <Icon name="alert" size="sm" />
      <p role="status">{problem ? PROBLEM[problem] : NOTICE[notice](now)}</p>
      {fix && !now.isElsewhere ? (
        <div className={styles.alertDo}>
          {notice === 'sharing_ended' ? (
            <Button size="sm" variant="primary" onClick={() => void recording().stop()}>
              Yes, finish
            </Button>
          ) : null}
          <Button size="sm" busy={isBusy} onClick={again(fix)}>
            {fix === 'call' ? 'Share the call again' : 'Use the microphone again'}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Seconds the strip shows. */
const SHOWN = 90;
const HEIGHT = 44;

/** One side of the conversation: a bar a second, the newest at the right. */
function Lane({
  who,
  side,
  bars,
  isOn,
}: {
  who: string;
  side: 'you' | 'others';
  bars: number[];
  isOn: boolean;
}) {
  const start = SHOWN - bars.length;
  return (
    <div className={styles.lane} data-side={side} data-on={isOn || undefined}>
      <span className={styles.laneName}>
        <i aria-hidden="true" />
        {who}
      </span>
      <svg
        viewBox={`0 0 ${SHOWN * 4} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <line x1="0" x2={SHOWN * 4} y1={HEIGHT / 2} y2={HEIGHT / 2} />
        {bars.map((level, index) => {
          const height = Math.max(1.5, level * HEIGHT);
          return (
            <rect
              key={index}
              x={(start + index) * 4 + 0.6}
              y={(HEIGHT - height) / 2}
              width="2.8"
              height={height}
              rx="1.2"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function Tape({ now }: { now: Snapshot }) {
  const last = now.tape.slice(-SHOWN);
  const hasOthers = now.setting === 'call' && now.mode === 'everyone';
  return (
    <div className={styles.tape} data-paused={now.phase !== 'recording' || undefined}>
      {hasOthers ? (
        <Lane
          who="Them"
          side="others"
          bars={last.map((each) => each.others)}
          isOn={now.sides.tab?.isNow ?? false}
        />
      ) : null}
      <Lane
        who={now.setting === 'room' ? 'Room' : 'You'}
        side="you"
        bars={last.map((each) => each.you)}
        isOn={now.sides.mic?.isNow ?? false}
      />
    </div>
  );
}

const ASK_MEMO = [
  'What did they ask you, and what did you answer?',
  'What did they say about the role, the team and the pay?',
  'What happens next, and by which day?',
  'What did you promise to send?',
];

export function LiveView({ now }: { now: Snapshot }) {
  const router = useRouter();
  const [isSure, setSure] = useState<'finish' | 'discard' | null>(null);
  const isOn = now.phase === 'recording';
  if (now.phase === 'ending' || now.phase === 'sent' || now.phase === 'starting') {
    return (
      <section className={styles.ending} aria-live="polite">
        <span className={styles.endMark} data-done={now.phase === 'sent' || undefined}>
          <Icon name={now.phase === 'sent' ? 'check' : 'upload'} />
        </span>
        <h2>
          {now.phase === 'starting'
            ? 'Starting'
            : now.phase === 'sent'
              ? 'All of it reached Rolish'
              : 'Sending the last of it'}
        </h2>
        <p>
          {now.phase === 'sent'
            ? 'It is being written down now. The notes are ready a few minutes after a long interview. You can close this page.'
            : now.phase === 'starting'
              ? 'One moment.'
              : now.notice === 'signed_out'
                ? 'You are signed out. Sign in again in another tab, then come back here.'
                : now.sendState === 'offline'
                  ? 'No connection. It is kept on this device and goes out when you are back. Open Rolish here again within a day.'
                  : `${now.waiting === 1 ? '1 piece' : `${now.waiting} pieces`} to go. Keep this page open until it is done.`}
        </p>
        {now.phase === 'sent' ? (
          <div className={styles.endDo}>
            {now.notesId ? (
              <Button
                variant="primary"
                onClick={() => {
                  router.push(`/notetaker/${now.notesId}`);
                  recording().settle();
                }}
              >
                Open the notes
              </Button>
            ) : null}
            <Button onClick={() => recording().settle()}>Record another</Button>
          </div>
        ) : null}
      </section>
    );
  }
  const isMemo = now.setting === 'memo';
  return (
    <div className={styles.live} data-testid="live" data-memo={isMemo || undefined}>
      <section className={styles.deck} aria-label="Recording">
        <header className={styles.deckHead}>
          <p className={styles.state} data-on={isOn || undefined}>
            <i aria-hidden="true" />
            {isOn ? 'Recording' : 'Paused'}
          </p>
          <h2>{now.title}</h2>
        </header>
        <p className={styles.clock} data-testid="record-clock">
          {clockOf(now.ms)}
        </p>
        <Tape now={now} />
        <div className={styles.controls}>
          {isOn ? (
            <button type="button" className={styles.pause} onClick={() => void recording().pause()}>
              <i aria-hidden="true" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              className={styles.resume}
              disabled={now.notice === 'sharing_ended' || now.notice === 'mic_ended'}
              onClick={() => void recording().resume()}
            >
              <i aria-hidden="true" />
              Go on
            </button>
          )}
          <button type="button" className={styles.stop} onClick={() => setSure('finish')}>
            <i aria-hidden="true" />
            Finish
          </button>
        </div>
        <NoticeLine now={now} />
        {isSure ? (
          <div className={styles.sure} role="group" aria-label="Are you sure?">
            <p>
              {isSure === 'finish'
                ? 'End the recording and write it up?'
                : 'Throw this recording away? Nothing of it is kept.'}
            </p>
            <div>
              <Button
                variant="primary"
                onClick={() => {
                  if (isSure === 'finish') void recording().stop();
                  else void recording().discard();
                  setSure(null);
                }}
              >
                {isSure === 'finish' ? 'Finish and write it up' : 'Throw it away'}
              </Button>
              <Button variant="ghost" onClick={() => setSure(null)}>
                Keep recording
              </Button>
            </div>
            {isSure === 'finish' && !now.isElsewhere ? (
              <button type="button" className={styles.plain} onClick={() => setSure('discard')}>
                Throw it away instead
              </button>
            ) : null}
          </div>
        ) : null}
        <p className={styles.fine}>
          {now.isElsewhere
            ? 'Another tab of this browser is recording. The buttons here reach it.'
            : now.setting === 'call'
              ? 'Go back to your call. This goes on behind it, and on every page of Rolish.'
              : 'Keep this page open and in front. The screen stays awake.'}
        </p>
      </section>
      {isMemo ? (
        <section className={styles.jot} aria-labelledby="jot-title">
          <h2 id="jot-title">Things to tell</h2>
          <ul className={styles.asks}>
            {ASK_MEMO.map((ask) => (
              <li key={ask}>{ask}</li>
            ))}
          </ul>
        </section>
      ) : (
        <Jot now={now} />
      )}
    </div>
  );
}

/** For somebody who prepared none: what is hard to find out once the call is over. */
const WORTH_ASKING = [
  'What happens next, and by which day will I hear?',
  'Who else will I meet, and what will they want to know?',
  'What is the pay range for this role?',
  'What would make you say after six months that this went well?',
];

/** One press each, for the moments worth finding again. */
const QUICK = ['Pay', 'Next step', 'I promised something', 'Come back to this'];

/** Their own notes, which is what there is to do while it records, and what they came to ask. */
function Jot({ now }: { now: Snapshot }) {
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const prepared = useAsks(now.interviewId);
  const asks = prepared && (prepared.length > 0 ? prepared : WORTH_ASKING);
  const add = (note: string) => void recording().mark(note);
  return (
    <div className={styles.beside} data-two={asks !== null || undefined}>
      <section className={styles.jot} aria-labelledby="jot-title">
        <h2 id="jot-title">Your own notes</h2>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            add(text);
            setText('');
            field.current?.focus();
          }}
        >
          <label className="visually-hidden" htmlFor="jot">
            A note at {clockOf(now.ms)}
          </label>
          <input
            id="jot"
            ref={field}
            value={text}
            maxLength={1000}
            autoComplete="off"
            placeholder="Write a few words"
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" variant="primary" disabled={text.trim() === ''}>
            Add
          </Button>
        </form>
        <div className={styles.quick} role="group" aria-label="Mark this moment">
          {QUICK.map((each) => (
            <button key={each} type="button" onClick={() => add(each)}>
              {each}
            </button>
          ))}
        </div>
        {now.marks.length > 0 ? (
          <ol className={styles.marks}>
            {now.marks.toReversed().map((mark) => (
              <li key={mark.clientMarkId}>
                <span>{clockOf(mark.atMs ?? 0)}</span>
                {mark.text}
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.fine}>
            Each note keeps its time, and stands beside what was said at that moment.
          </p>
        )}
      </section>
      {asks ? (
        <section className={styles.jot} aria-labelledby="asks-title" data-testid="asks-at-hand">
          <h2 id="asks-title">
            {asks === WORTH_ASKING ? 'Worth asking before the end' : 'Your questions for them'}
          </h2>
          <ul className={styles.asks}>
            {asks.map((ask) => {
              const isAsked = now.marks.some((mark) => mark.text === askedOf(ask));
              return (
                <li key={ask} data-done={isAsked || undefined}>
                  <span>{ask}</span>
                  <button type="button" disabled={isAsked} onClick={() => add(askedOf(ask))}>
                    {isAsked ? <Icon name="check" size="sm" /> : null}
                    {isAsked ? 'Asked' : 'Mark asked'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
const askedOf = (ask: string) => `Asked: ${ask}`.slice(0, 1000).trim();

/** What they prepared to ask. Null: not known yet. Without a connection it is as if there were none. */
function useAsks(interviewId: string | null): string[] | null {
  const [found, setFound] = useState<{ of: string; asks: string[] } | null>(null);
  useEffect(() => {
    if (!interviewId) return;
    let isGone = false;
    const keep = (asks: string[]) => {
      if (!isGone) setFound({ of: interviewId, asks });
    };
    asksAtHandAction(interviewId).then(
      (result) => keep(result.ok ? result.asks : []),
      () => keep([]),
    );
    return () => {
      isGone = true;
    };
  }, [interviewId]);
  if (!interviewId) return NONE;
  return found?.of === interviewId ? found.asks : null;
}
const NONE: string[] = [];

/** A recording whose page was closed. Every way on is a choice, and nothing is lost by waiting. */
export function BrokenNote({ now, isCard }: { now: Snapshot; isCard?: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  if (!now.broken) return null;
  const carryOn = async () => {
    setBusy(true);
    setProblem(null);
    const { openStreams, problemOf } = await import('./open-streams');
    try {
      const request = await recording().brokenSetting();
      if (request && !(await recording().carryOn(await openStreams(request)))) {
        setProblem('Another tab of this browser is recording. Finish that one first.');
      }
    } catch (error) {
      setProblem(PROBLEM[problemOf(error)]);
    }
    setBusy(false);
  };
  return (
    <section className={isCard ? styles.broken : styles.brokenBar} data-testid="broken">
      <div>
        <h2>A recording broke off</h2>
        <p>
          {now.broken.title}. Its page was closed at {clockOf(now.broken.ms)}. What was said until
          then is safe.
        </p>
        {problem ? (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        ) : null}
      </div>
      <div className={styles.brokenDo}>
        {isCard ? (
          <Button variant="primary" busy={isBusy} onClick={() => void carryOn()}>
            Carry on recording
          </Button>
        ) : (
          <ButtonLink href="/notetaker/record" variant="primary" size="sm">
            Carry on
          </ButtonLink>
        )}
        <Button size={isCard ? undefined : 'sm'} onClick={() => void recording().finishLeftOver()}>
          Write up what is there
        </Button>
        {isCard ? (
          <Button variant="ghost" onClick={() => void recording().discardLeftOver()}>
            Throw it away
          </Button>
        ) : null}
      </div>
    </section>
  );
}
