'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import {
  correctWordsAction,
  nameOthersAction,
  nameSpeakerAction,
  retrySummaryAction,
} from '@/app/actions/notetaker';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon, Popover } from '@/components/ui';
import type { TranscriptEntry } from '@/modules/notetaker';
import { formatClock } from '../transcript';
import { GapLine, MARK_WORDS } from './Transcript';
import styles from './notetaker.module.css';
import own from './words.module.css';

type Turn = Extract<TranscriptEntry, { type: 'turn' }>;

/** Marks the words that were looked for, so that they are found by eye. */
function Marked({ text, find }: { text: string; find: string }) {
  if (find.length < 2) return text;
  const parts: { text: string; isHit: boolean }[] = [];
  const low = text.toLowerCase();
  const wanted = find.toLowerCase();
  let at = 0;
  for (let hit = low.indexOf(wanted); hit >= 0; hit = low.indexOf(wanted, at)) {
    parts.push(
      { text: text.slice(at, hit), isHit: false },
      { text: text.slice(hit, hit + wanted.length), isHit: true },
    );
    at = hit + wanted.length;
  }
  parts.push({ text: text.slice(at), isHit: false });
  return parts.map((part, index) =>
    part.isHit ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
  );
}

function WhoSaidIt({
  sessionId,
  turn,
  label,
  isUnknown,
}: {
  sessionId: number;
  turn: Turn;
  label: string;
  isUnknown: boolean;
}) {
  const { pending, error, run } = useRun();
  const router = useRouter();
  const [name, setName] = useState(turn.name ?? '');
  const ids = turn.parts?.map((part) => part.id) ?? [];
  const say = (side: 'you' | 'others', named: string | null) =>
    run(
      () => nameSpeakerAction(sessionId, { segmentIds: ids, side, name: named }),
      () => router.refresh(),
    );
  if (isUnknown) {
    return (
      <span
        className={own.who}
        role="group"
        aria-label={`Who said this at ${formatClock(turn.atMs)}?`}
      >
        <button type="button" disabled={pending} onClick={() => say('you', null)}>
          Me
        </button>
        <button type="button" disabled={pending} onClick={() => say('others', null)}>
          Them
        </button>
        <Problem error={error} />
      </span>
    );
  }
  return (
    <Popover label={label} title="Who said this?">
      <form
        className={own.name}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          say('others', name.trim() || null);
        }}
      >
        <Button size="sm" busy={pending} onClick={() => say('you', null)}>
          I did
        </Button>
        <label>
          Somebody else
          <input
            value={name}
            maxLength={80}
            placeholder="Their name, if you like"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <Button size="sm" type="submit" variant="primary" busy={pending}>
          Save
        </Button>
        <Problem error={error} />
      </form>
    </Popover>
  );
}

function TurnLine({
  sessionId,
  turn,
  othersName,
  find,
}: {
  sessionId: number;
  turn: Turn;
  othersName: string | null;
  find: string;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [texts, setTexts] = useState<string[] | null>(null);
  const parts = turn.parts ?? [];
  const label = turn.speaker === 'Others' ? (turn.name ?? othersName ?? 'Others') : turn.speaker;
  const save = () =>
    run(
      () =>
        correctWordsAction(
          sessionId,
          parts.map((part, index) => ({ id: part.id, text: texts?.[index] ?? part.text })),
        ),
      () => {
        setTexts(null);
        router.refresh();
      },
    );
  return (
    <li
      id={turn.mark ? undefined : `t${turn.atMs}`}
      className={turn.mark ? styles.marked : undefined}
      data-testid="turn"
      data-speaker={turn.speaker}
      data-mark={turn.mark ?? undefined}
    >
      <span className={`${styles.time} ${own.clock}`}>{formatClock(turn.atMs)}</span>
      <div>
        <div className={own.head}>
          <span className={styles.speaker}>
            {parts.length > 0 ? (
              <WhoSaidIt
                sessionId={sessionId}
                turn={turn}
                label={label}
                isUnknown={turn.speaker === 'Someone'}
              />
            ) : (
              label
            )}
          </span>
          {parts.length > 0 && !texts ? (
            <button
              type="button"
              className={own.edit}
              onClick={() => setTexts(parts.map((part) => part.text))}
            >
              <Icon name="edit" size="sm" />
              <span className="visually-hidden">
                Correct what was said at {formatClock(turn.atMs)}
              </span>
            </button>
          ) : null}
        </div>
        {turn.mark ? <p className={styles.mark}>{MARK_WORDS[turn.mark]}</p> : null}
        {texts ? (
          <div className={own.editor}>
            {texts.map((text, index) => (
              <textarea
                key={parts[index]?.id}
                aria-label={`Sentence ${index + 1}`}
                value={text}
                rows={2}
                maxLength={5000}
                onChange={(event) =>
                  setTexts(texts.map((old, at) => (at === index ? event.target.value : old)))
                }
              />
            ))}
            <Problem error={error} />
            <div className={styles.row}>
              <Button size="sm" variant="primary" busy={pending} onClick={save}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setTexts(null)}>
                Leave it
              </Button>
            </div>
          </div>
        ) : (
          <p className={styles.text}>
            <Marked text={turn.text} find={find} />
          </p>
        )}
      </div>
    </li>
  );
}

/** Every word, to read, search and put right. */
export function Words({
  sessionId,
  entries,
  othersName,
  isEdited,
  canRewrite,
}: {
  sessionId: number;
  entries: TranscriptEntry[];
  othersName: string | null;
  /** Something was changed since the notes were written. */
  isEdited: boolean;
  canRewrite: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [find, setFind] = useState('');
  const [name, setName] = useState(othersName ?? '');
  const wanted = find.trim();
  const shown = useMemo(
    () =>
      wanted.length < 2
        ? entries
        : entries.filter(
            (entry) =>
              entry.type === 'turn' && entry.text.toLowerCase().includes(wanted.toLowerCase()),
          ),
    [entries, wanted],
  );
  const hasOthers = entries.some((entry) => entry.type === 'turn' && entry.speaker === 'Others');
  const unknown = entries.filter(
    (entry) => entry.type === 'turn' && entry.speaker === 'Someone',
  ).length;
  return (
    <>
      <div className={own.tools}>
        <label className={own.find}>
          <Icon name="search" size="sm" />
          <span className="visually-hidden">Find in this interview</span>
          <input
            type="search"
            value={find}
            placeholder="Find a word"
            onChange={(event) => setFind(event.target.value)}
          />
        </label>
        {hasOthers ? (
          <Popover icon="edit" label={othersName ?? 'Name them'} title="Who did you talk to?">
            <form
              className={own.name}
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                run(
                  () => nameOthersAction(sessionId, name),
                  () => router.refresh(),
                );
              }}
            >
              <label>
                Shown in place of “Others”
                <input
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <Button size="sm" type="submit" variant="primary" busy={pending}>
                Save
              </Button>
            </form>
          </Popover>
        ) : null}
      </div>
      {unknown > 0 ? (
        <p className={own.note}>
          One microphone heard everybody. Say who spoke in{' '}
          {unknown === 1 ? '1 line' : `${unknown} lines`} and the notes get better.
        </p>
      ) : null}
      {isEdited && canRewrite ? (
        <div className={own.note} data-testid="edited">
          <span>You changed the transcript after the notes were written.</span>
          <Button
            size="sm"
            busy={pending}
            onClick={() =>
              run(
                () => retrySummaryAction(sessionId),
                () => router.refresh(),
              )
            }
          >
            Write the notes again
          </Button>
        </div>
      ) : null}
      <Problem error={error} />
      <div className={styles.wordsIn} tabIndex={0} role="region" aria-label="Every word">
        {shown.length === 0 ? (
          <p className={styles.small}>Nobody said that.</p>
        ) : (
          <ol className={styles.transcript} aria-label="Transcript">
            {shown.map((entry, index) =>
              entry.type === 'gap' ? (
                <GapLine key={`gap${index}`} entry={entry} />
              ) : (
                <TurnLine
                  key={`${entry.atMs}-${entry.parts?.[0]?.id ?? index}`}
                  sessionId={sessionId}
                  turn={entry}
                  othersName={othersName}
                  find={wanted}
                />
              ),
            )}
          </ol>
        )}
      </div>
    </>
  );
}
