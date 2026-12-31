'use client';

import Link from 'next/link';
import { useState } from 'react';
import { markPromiseAction } from '@/app/actions/debrief';
import { Problem, useRun } from '@/components/forms';
import { ButtonLink, Icon } from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import type { Debrief, Kept } from '../types';
import phone from '@/components/ui/phone.module.css';
import styles from './debrief.module.css';

/** An interview that is over and has no notes yet. */
export interface Fresh {
  id: number;
  companyName: string;
  roleTitle: string;
  /** "Today", "Yesterday", or the day. */
  when: string;
}

/** The first thing on the page: write it down while it is fresh. */
export function WriteNow({ fresh, isFirst }: { fresh: Fresh[]; isFirst: boolean }) {
  const [next, ...others] = fresh;
  return (
    <section className={styles.now} data-testid="debrief-start">
      <div>
        <h2>{next ? `How was ${shownName(next.companyName)}?` : 'Just out of an interview?'}</h2>
        <p className={phone.wide}>
          {next
            ? `${next.roleTitle}, ${next.when}. Write down what they asked while you still know.`
            : 'Write down what they asked and what was promised. Ten minutes now saves the next round.'}
        </p>
        <div className={styles.adds}>
          <ButtonLink
            href={next ? `/notetaker/write?interview=${next.id}` : '/notetaker/write'}
            variant="primary"
          >
            Write my notes
          </ButtonLink>
          {others.slice(0, 2).map((each) => (
            <Link key={each.id} href={`/notetaker/write?interview=${each.id}`}>
              {shownName(each.companyName)}, {each.when}
            </Link>
          ))}
          {next ? <Link href="/notetaker/write">Another interview</Link> : null}
        </div>
      </div>
      <ol className={phone.wide} aria-label="What you write down" data-first={isFirst || undefined}>
        <li>
          <Icon name="chat" />
          <span>
            <b>What they asked</b>
            Practise the ones that went badly
          </span>
        </li>
        <li>
          <Icon name="bell" />
          <span>
            <b>What was promised</b>
            We remind you on the day
          </span>
        </li>
        <li>
          <Icon name="send" />
          <span>
            <b>A thank-you mail</b>
            Written from your notes
          </span>
        </li>
      </ol>
    </section>
  );
}

const share = (note: Debrief, went: string) =>
  note.questions.filter((each) => each.went === went).length;

/** One note in the list: the company, how the questions went, what is still open. */
export function DebriefList({ notes }: { notes: Debrief[] }) {
  return (
    <ul className={styles.notes} aria-label="Your notes">
      {notes.map((note) => {
        const open = note.promises.filter((each) => !each.isDone);
        return (
          <li key={note.id} data-testid="debrief-item">
            <div>
              <h3>
                <Link href={`/notetaker/notes/${note.id}`}>{shownName(note.companyName)}</Link>
              </h3>
              <p>
                {note.roleTitle}, {writeNearDay(note.heldOn)}
              </p>
            </div>
            {note.questions.length > 0 ? (
              <div className={styles.dots}>
                <span aria-hidden="true">
                  {(['well', 'fine', 'badly'] as const).flatMap((went) =>
                    Array.from({ length: share(note, went) }, (_, index) => (
                      <i key={`${went}${index}`} data-went={went} />
                    )),
                  )}
                </span>
                <p className={phone.wide}>
                  {note.questions.length} asked, {share(note, 'well')} went well
                </p>
              </div>
            ) : null}
            {open[0] ? (
              <p className={`${styles.openOne} ${phone.wide}`}>
                <b>{open[0].isMine ? 'You' : 'They'}</b> {open[0].what}
                {open.length > 1 ? ` and ${open.length - 1} more` : ''}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Every promise that is still open, across interviews, to tick off. */
export function OpenPromises({ notes, today }: { notes: Debrief[]; today: string }) {
  const open = notes
    .flatMap((note) =>
      note.promises.filter((each) => !each.isDone).map((each) => ({ ...each, note })),
    )
    .sort((a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'));
  if (open.length === 0) return null;
  return (
    <section className={styles.due} data-testid="promises">
      <h2>Promises still open</h2>
      <ul>
        {open.map((each) => (
          <Tick key={each.id} promise={each} company={each.note.companyName} today={today} />
        ))}
      </ul>
    </section>
  );
}

function Tick({ promise, company, today }: { promise: Kept; company: string; today: string }) {
  const { error, run } = useRun();
  const [isDone, setDone] = useState(promise.isDone);
  const state = !promise.dueOn
    ? null
    : promise.dueOn < today
      ? 'late'
      : promise.dueOn === today
        ? 'today'
        : 'later';
  return (
    <li data-done={isDone || undefined}>
      <label>
        <input
          type="checkbox"
          checked={isDone}
          onChange={(event) => {
            const next = event.target.checked;
            setDone(next);
            run(async () => {
              const result = await markPromiseAction(promise.id, next);
              if (!result.ok) setDone(!next);
              return result;
            });
          }}
        />
        <span>
          <b>{promise.what}</b>
          <small>
            {promise.isMine
              ? `You promised ${shownName(company)}`
              : `${shownName(company)} promised you`}
          </small>
        </span>
      </label>
      {promise.dueOn ? (
        <time dateTime={promise.dueOn} data-state={state}>
          {state === 'today' ? 'Today' : writeNearDay(promise.dueOn)}
        </time>
      ) : null}
      <Problem error={error} />
    </li>
  );
}
