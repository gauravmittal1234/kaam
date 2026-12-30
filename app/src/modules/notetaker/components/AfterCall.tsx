'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { addMarkAction, deleteMarkAction, linkNotesAction } from '@/app/actions/notetaker';
import { setStageAction } from '@/app/actions/outreach';
import { setReminderAction } from '@/app/actions/reminders';
import { Problem, useRun } from '@/components/forms';
import { Button, ButtonLink, Dialog, Icon, SelectField, useToast } from '@/components/ui';
import type { NotesView } from '@/modules/notetaker';
import { COPY_PARTS, copyAsText, copyOf, type CopyPart } from '../copy';
import { formatClock } from '../transcript';
import own from './words.module.css';
import styles from './notetaker.module.css';

export interface AfterCallFacts {
  /** Their application is still at an earlier stage. */
  canMoveToInterview: boolean;
  /** It is under way, so a reminder can be set on it. */
  canRemind: boolean;
  interviews: { id: string; label: string }[];
}

/** What the notes are good for, each by the person's own press. */
export function AfterCall({ notes, facts }: { notes: NotesView; facts: AfterCallFacts }) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, run } = useRun();
  const [interviewId, setInterviewId] = useState('');
  const hasQuestions = notes.points.some((point) => point.kind === 'question');
  return (
    <section aria-label="Use these notes">
      <div className={own.after}>
        {notes.pitchId === null &&
        notes.bookedInterviewId === null &&
        facts.interviews.length > 0 ? (
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (interviewId) {
                run(
                  () => linkNotesAction(notes.id, interviewId),
                  () => router.refresh(),
                );
              }
            }}
          >
            <b>Which interview was this?</b>
            <SelectField
              name="interview"
              label="Interview"
              hideLabel
              value={interviewId}
              onChange={(event) => setInterviewId(event.target.value)}
            >
              <option value="">Choose one</option>
              {facts.interviews.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.label}
                </option>
              ))}
            </SelectField>
            <Button size="sm" type="submit" busy={pending} disabled={!interviewId}>
              Link it
            </Button>
          </form>
        ) : null}
        {facts.canMoveToInterview && notes.pitchId ? (
          <div>
            <b>Move the application on</b>
            <p>It is not at “Interview” yet.</p>
            <Button
              size="sm"
              busy={pending}
              onClick={() =>
                run(
                  () => setStageAction(notes.pitchId, 'interview'),
                  () => {
                    toast('Moved to “Interview”.');
                    router.refresh();
                  },
                )
              }
            >
              Move to Interview
            </Button>
          </div>
        ) : null}
        <div>
          <b>Look back on it</b>
          <p>
            {hasQuestions
              ? 'The questions and promises are filled in. Add how it went.'
              : 'Write down how it went while it is fresh.'}
          </p>
          <ButtonLink size="sm" href={`/notetaker/write?from=${notes.id}`}>
            Add how it went
          </ButtonLink>
        </div>
        {hasQuestions ? (
          <div>
            <b>Ready for the next round</b>
            <p>Practise what they really asked, aloud.</p>
            <ButtonLink size="sm" href="/prep#asked">
              Practise
            </ButtonLink>
          </div>
        ) : null}
      </div>
      <Problem error={error} />
    </section>
  );
}

/** "We will write by Friday" as a reminder on the application, if they want one. */
export function RemindOnDay({
  pitchId,
  day,
  text,
}: {
  pitchId: number;
  day: string;
  text: string;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const [isSet, setDone] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        busy={pending}
        disabled={isSet}
        onClick={() =>
          run(
            () => setReminderAction(pitchId, { choice: 'date', day, note: text.slice(0, 200) }),
            () => {
              setDone(true);
              toast('We remind you on that day.');
            },
          )
        }
      >
        {isSet ? 'Reminder set' : 'Remind me'}
      </Button>
      <Problem error={error} />
    </>
  );
}

/** What they typed themselves, during the call or since. */
export function OwnMarks({ notes }: { notes: NotesView }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [text, setText] = useState('');
  return (
    <>
      {notes.marks.length > 0 ? (
        <ul className={own.own} data-testid="own-marks">
          {notes.marks.map((mark) => (
            <li key={mark.id}>
              {mark.atMs === null ? (
                <span>Later</span>
              ) : (
                <a href={nearest(mark.atMs, notes)}>{formatClock(mark.atMs)}</a>
              )}
              <p>{mark.text}</p>
              <button
                type="button"
                className={own.edit}
                disabled={pending}
                onClick={() =>
                  run(
                    () => deleteMarkAction(notes.id, mark.id),
                    () => router.refresh(),
                  )
                }
              >
                <Icon name="x" size="sm" />
                <span className="visually-hidden">Delete this note</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className={own.addOwn}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          run(
            () => addMarkAction(notes.id, text),
            () => {
              setText('');
              router.refresh();
            },
          );
        }}
      >
        <input
          aria-label="A note of your own"
          value={text}
          maxLength={1000}
          placeholder="Add something you remember"
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" busy={pending} disabled={text.trim() === ''}>
          Add
        </Button>
      </form>
      <Problem error={error} />
    </>
  );
}
const nearest = (atMs: number, { transcript }: NotesView) => {
  const turn = transcript.findLast(
    (entry) => entry.type === 'turn' && entry.mark === null && entry.atMs <= atMs,
  );
  return turn ? `#t${turn.atMs}` : '#transcript';
};

const PART: Record<CopyPart, string> = {
  summary: 'The notes',
  own: 'What I typed myself',
  words: 'Every word that was said',
};

/** A copy to keep or give away. Nothing is chosen for them that quotes the other side in full. */
export function TakeCopy({ notes }: { notes: NotesView }) {
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  const has: Record<CopyPart, boolean> = {
    summary: notes.points.length > 0,
    own: notes.marks.length > 0,
    words: notes.transcript.some((entry) => entry.type === 'turn'),
  };
  const [parts, setParts] = useState<CopyPart[]>(['summary']);
  const [isRefused, setRefused] = useState(false);
  const chosen = COPY_PARTS.filter((part) => parts.includes(part) && has[part]);
  const query = chosen.map((part) => `part=${part}`).join('&');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyAsText(copyOf(notes, chosen)));
      toast('Copied.');
      setOpen(false);
    } catch {
      setRefused(true);
    }
  };
  if (!Object.values(has).some(Boolean)) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Icon name="download" size="sm" />
        Take a copy
      </Button>
      <Dialog isOpen={isOpen} onClose={() => setOpen(false)} title="Take a copy">
        <div className={own.parts}>
          <p>Rolish sends it to nobody. If you pass it on, others will read what was said.</p>
          {COPY_PARTS.filter((part) => has[part]).map((part) => (
            <label key={part}>
              <input
                type="checkbox"
                checked={parts.includes(part)}
                onChange={(event) =>
                  setParts(
                    event.target.checked ? [...parts, part] : parts.filter((each) => each !== part),
                  )
                }
              />
              {PART[part]}
            </label>
          ))}
          {isRefused ? (
            <p className={styles.error} role="alert">
              Your browser did not allow copying. Take the PDF instead.
            </p>
          ) : null}
          <div className={styles.row}>
            <Button variant="primary" disabled={chosen.length === 0} onClick={() => void copy()}>
              Copy as text
            </Button>
            {chosen.length > 0 ? (
              <ButtonLink
                href={`/api/notetaker/page/notes/${notes.id}/pdf?${query}`}
                download
                prefetch={false}
              >
                Download as PDF
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </Dialog>
    </>
  );
}
