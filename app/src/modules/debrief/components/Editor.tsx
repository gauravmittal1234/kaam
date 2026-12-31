'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { deleteDebriefAction, draftThanksAction, saveDebriefAction } from '@/app/actions/debrief';
import { startPracticeAction } from '@/app/actions/practice';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, Field, Icon, TextAreaField } from '@/components/ui';
import { writeNearDay } from '@/lib/india-time';
import { useKeptDraft } from '@/lib/kept-draft';
import { thankYouFrom } from '../thank-you';
import { LIMITS, WENT, WENT_LABEL, type Debrief, type InterviewToWrite, type Went } from '../types';
import styles from './debrief.module.css';

interface AskedRow {
  key: number;
  text: string;
  went: Went;
}
interface PromiseRow {
  key: number;
  id: number | null;
  isMine: boolean;
  what: string;
  dueOn: string;
}
interface Form {
  companyName: string;
  roleTitle: string;
  heldOn: string;
  met: string;
  wentWell: string;
  wouldChange: string;
  learned: string;
  liked: string;
  questions: AskedRow[];
  promises: PromiseRow[];
}
export interface Start {
  companyName: string;
  roleTitle: string;
  heldOn: string;
  met: string;
  /** From a recording: what was asked, promised and said about the job. */
  askedThere?: string[];
  promisedThere?: { isMine: boolean; what: string; dueOn: string | null }[];
  learnedThere?: string;
}

const formOf = (note: Debrief | null, start: Start): Form => ({
  companyName: note?.companyName ?? start.companyName,
  roleTitle: note?.roleTitle ?? start.roleTitle,
  heldOn: note?.heldOn ?? start.heldOn,
  met: note?.met ?? start.met,
  wentWell: note?.wentWell ?? '',
  wouldChange: note?.wouldChange ?? '',
  learned: note?.learned ?? start.learnedThere ?? '',
  liked: note?.liked ?? '',
  questions: [
    ...(note?.questions.map((each, key) => ({ ...each, key })) ?? []),
    // There is always a line to write on.
    ...(note?.questions.length
      ? []
      : (start.askedThere?.length ? start.askedThere : ['']).map((text, key) => ({
          key,
          text,
          went: 'fine' as const,
        }))),
  ],
  promises:
    note?.promises.map((each, key) => ({
      key,
      id: each.id,
      isMine: each.isMine,
      what: each.what,
      dueOn: each.dueOn ?? '',
    })) ??
    start.promisedThere?.map((each, key) => ({
      ...each,
      key,
      id: null,
      dueOn: each.dueOn ?? '',
    })) ??
    [],
});
const isForm = (value: unknown): value is Form =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as Form).questions) &&
  Array.isArray((value as Form).promises) &&
  typeof (value as Form).companyName === 'string' &&
  typeof (value as Form).liked === 'string';

/** Notes of one interview: what they asked, how it went, what was promised, and the thank-you. */
export function Editor({
  note,
  start,
  interviewId,
  unwritten = [],
  fromNotesId = null,
  person,
  from,
  canReply,
}: {
  note: Debrief | null;
  start: Start;
  interviewId: number | null;
  /** What these notes may be about, while no interview is named. */
  unwritten?: InterviewToWrite[];
  /** The recording it is filled in from. */
  fromNotesId?: number | null;
  person: number;
  /** The candidate's own name, for the foot of the mail. */
  from: string | null;
  canReply: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  /** As it is kept on the server. A note not saved yet: as it opened. */
  const [saved, setSaved] = useState(() => formOf(note, start));
  const [form, setForm] = useState(saved);
  /** A note that is there is read. It is a form only once they ask to change it. */
  const [isEditing, setEditing] = useState(note === null);
  const [isJustSaved, setJustSaved] = useState(false);
  const [about, setAbout] = useState(interviewId);
  /** Its facts are filled in, and only over what nobody typed. */
  const pick = (next: InterviewToWrite | null) => {
    const before = unwritten.find(({ id }) => id === about) ?? (note ? null : saved);
    const facts = next ?? saved;
    setAbout(next?.id ?? null);
    const fill = (key: 'companyName' | 'roleTitle' | 'heldOn' | 'met') =>
      form[key] === '' || form[key] === before?.[key] ? facts[key] : form[key];
    change({
      companyName: fill('companyName'),
      roleTitle: fill('roleTitle'),
      heldOn: fill('heldOn'),
      met: fill('met'),
    });
  };
  const place = useRef<HTMLDivElement>(null);
  const goTo = (selector: string) =>
    requestAnimationFrame(() => place.current?.querySelector<HTMLElement>(selector)?.focus());
  const nextKey = useRef(1000);
  const list = useRef<HTMLOListElement>(null);
  const kept = useKeptDraft<Form>({
    name: note
      ? `debrief-${note.id}`
      : `debrief-new-${fromNotesId ? `from-${fromNotesId}` : (interviewId ?? 'other')}`,
    person,
    value: form,
    start: saved,
    read: (value) => (isForm(value) ? value : null),
    restore: (found) => {
      setForm(found);
      setEditing(true);
    },
  });
  const change = (part: Partial<Form>) => setForm((now) => ({ ...now, ...part }));
  const stop = () => {
    setForm(saved);
    setAbout(interviewId);
    kept.clear();
    setEditing(false);
    goTo('[data-edit]');
  };
  const setAsked = (key: number, part: Partial<AskedRow>) =>
    change({
      questions: form.questions.map((each) => (each.key === key ? { ...each, ...part } : each)),
    });
  const setPromise = (key: number, part: Partial<PromiseRow>) =>
    change({
      promises: form.promises.map((each) => (each.key === key ? { ...each, ...part } : each)),
    });
  function addQuestion() {
    if (form.questions.length >= LIMITS.questions) return;
    change({
      questions: [...form.questions, { key: (nextKey.current += 1), text: '', went: 'fine' }],
    });
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLTextAreaElement>('li:last-child textarea')?.focus(),
    );
  }
  const addPromise = (isMine: boolean) =>
    change({
      promises: [
        ...form.promises,
        { key: (nextKey.current += 1), id: null, isMine, what: '', dueOn: '' },
      ],
    });

  return (
    <div ref={place} className={styles.write} data-testid="debrief">
      {!isEditing ? (
        <Reading
          form={saved}
          isJustSaved={isJustSaved}
          onEdit={() => {
            setJustSaved(false);
            setEditing(true);
            goTo('form');
          }}
        />
      ) : (
        <form
          className={styles.form}
          tabIndex={-1}
          aria-label="Your notes"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () =>
                saveDebriefAction(note?.id ?? null, {
                  interviewId: about,
                  companyName: form.companyName,
                  roleTitle: form.roleTitle,
                  heldOn: form.heldOn,
                  met: form.met,
                  wentWell: form.wentWell,
                  wouldChange: form.wouldChange,
                  learned: form.learned,
                  liked: form.liked,
                  questions: form.questions.map(({ text, went }) => ({ text, went })),
                  promises: form.promises.map(({ id, isMine, what, dueOn }) => ({
                    id,
                    isMine,
                    what,
                    dueOn: dueOn || null,
                  })),
                }),
              ({ id }) => {
                kept.clear();
                if (!note) return router.push(`/notetaker/notes/${id}`);
                setSaved(form);
                setJustSaved(true);
                setEditing(false);
                // The title over it and the list of notes say the same.
                router.refresh();
                window.scrollTo({ top: 0 });
                goTo('[data-edit]');
              },
            );
          }}
        >
          <Part title="The interview">
            {interviewId === null && unwritten.length > 0 ? (
              <fieldset className={styles.which}>
                <legend>Which interview was it?</legend>
                {[...unwritten, null].map((each) => (
                  <label key={each?.id ?? 'none'}>
                    <input
                      type="radio"
                      name="interview"
                      checked={about === (each?.id ?? null)}
                      onChange={() => pick(each)}
                    />
                    {each ? `${each.companyName}, ${writeNearDay(each.heldOn)}` : 'Another one'}
                  </label>
                ))}
              </fieldset>
            ) : null}
            <div className={styles.facts}>
              <Field
                name="companyName"
                label="Company"
                required
                maxLength={LIMITS.name}
                value={form.companyName}
                onChange={(event) => change({ companyName: event.target.value })}
              />
              <Field
                name="roleTitle"
                label="Role"
                required
                maxLength={LIMITS.roleTitle}
                value={form.roleTitle}
                onChange={(event) => change({ roleTitle: event.target.value })}
              />
              <Field
                name="heldOn"
                label="Day"
                type="date"
                required
                value={form.heldOn}
                onChange={(event) => change({ heldOn: event.target.value })}
              />
              <Field
                name="met"
                label="Who you spoke with"
                maxLength={LIMITS.name}
                value={form.met}
                onChange={(event) => change({ met: event.target.value })}
              />
            </div>
          </Part>

          <Part title="What did they ask?" about="In your own words, before it fades.">
            <ol className={styles.asked} ref={list}>
              {form.questions.map((each, index) => (
                <li key={each.key} data-went={each.text.trim() ? each.went : undefined}>
                  <textarea
                    rows={1}
                    aria-label={`Question ${index + 1}`}
                    placeholder="They asked"
                    maxLength={LIMITS.question}
                    value={each.text}
                    onChange={(event) => setAsked(each.key, { text: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;
                      event.preventDefault();
                      addQuestion();
                    }}
                  />
                  <fieldset>
                    <legend className="visually-hidden">How question {index + 1} went</legend>
                    {WENT.map((went) => (
                      <label key={went} data-went={went}>
                        <input
                          type="radio"
                          name={`went-${each.key}`}
                          checked={each.went === went}
                          onChange={() => setAsked(each.key, { went })}
                        />
                        {WENT_LABEL[went]}
                      </label>
                    ))}
                  </fieldset>
                  {note && each.went === 'badly' && each.text.trim().length >= 5 ? (
                    <PractiseThis question={each.text.trim()} />
                  ) : null}
                  <button
                    type="button"
                    className={styles.cross}
                    aria-label={`Remove question ${index + 1}`}
                    onClick={() =>
                      change({ questions: form.questions.filter(({ key }) => key !== each.key) })
                    }
                  >
                    <Icon name="x" size="sm" />
                  </button>
                </li>
              ))}
            </ol>
            <Button
              variant="ghost"
              size="sm"
              disabled={form.questions.length >= LIMITS.questions}
              onClick={addQuestion}
            >
              <Icon name="plus" size="sm" />
              Another question
            </Button>
          </Part>

          <Part title="How did it go?">
            <div className={styles.pair}>
              <TextAreaField
                name="wentWell"
                label="What went well"
                rows={4}
                maxLength={LIMITS.text}
                value={form.wentWell}
                onChange={(event) => change({ wentWell: event.target.value })}
              />
              <TextAreaField
                name="wouldChange"
                label="What you would do differently"
                rows={4}
                maxLength={LIMITS.text}
                value={form.wouldChange}
                onChange={(event) => change({ wouldChange: event.target.value })}
              />
            </div>
            <TextAreaField
              name="learned"
              label="What you learned about the job, the team or the pay"
              rows={3}
              maxLength={LIMITS.text}
              value={form.learned}
              onChange={(event) => change({ learned: event.target.value })}
            />
          </Part>

          <Part
            title="What was promised?"
            about="With a day, it comes back to you on that morning."
          >
            {form.promises.length > 0 ? (
              <ul className={styles.promises}>
                {form.promises.map((each, index) => (
                  <li key={each.key}>
                    <b data-mine={each.isMine || undefined}>{each.isMine ? 'You' : 'They'}</b>
                    <input
                      type="text"
                      aria-label={`Promise ${index + 1}`}
                      placeholder={
                        each.isMine ? 'Send the case study' : 'Tell me about the next round'
                      }
                      maxLength={LIMITS.promise}
                      value={each.what}
                      onChange={(event) => setPromise(each.key, { what: event.target.value })}
                    />
                    <input
                      type="date"
                      aria-label={`Day for promise ${index + 1}`}
                      value={each.dueOn}
                      onChange={(event) => setPromise(each.key, { dueOn: event.target.value })}
                    />
                    <button
                      type="button"
                      className={styles.cross}
                      aria-label={`Remove promise ${index + 1}`}
                      onClick={() =>
                        change({ promises: form.promises.filter(({ key }) => key !== each.key) })
                      }
                    >
                      <Icon name="x" size="sm" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className={styles.adds}>
              <Button
                size="sm"
                disabled={form.promises.length >= LIMITS.promises}
                onClick={() => addPromise(true)}
              >
                <Icon name="plus" size="sm" />I promised
              </Button>
              <Button
                size="sm"
                disabled={form.promises.length >= LIMITS.promises}
                onClick={() => addPromise(false)}
              >
                <Icon name="plus" size="sm" />
                They promised
              </Button>
            </div>
          </Part>

          <div className={styles.save} data-action-bar>
            <Problem error={error} />
            <Button type="submit" variant="primary" busy={pending}>
              Save my notes
            </Button>
            {note ? (
              <Button variant="ghost" disabled={pending} onClick={stop}>
                Cancel
              </Button>
            ) : null}
            <span role="status">{kept.isKept ? 'Not saved yet. Kept in this browser.' : null}</span>
            {note ? (
              <span className={styles.end}>
                <ConfirmButton
                  label="Delete"
                  title="Delete these notes?"
                  question="The questions, your words and the promises go for good."
                  confirmLabel="Delete them"
                  isDestructive
                  variant="ghost"
                  action={async () => {
                    const result = await deleteDebriefAction(note.id);
                    if (result.ok) {
                      kept.clear();
                      router.push('/notetaker');
                    }
                    return result;
                  }}
                />
              </span>
            ) : null}
          </div>
        </form>
      )}
      <Thanks
        id={note?.id ?? null}
        canReply={canReply}
        liked={form.liked}
        onLiked={isEditing ? (liked) => change({ liked }) : null}
        mail={thankYouFrom({
          roleTitle: form.roleTitle,
          met: form.met,
          liked: form.liked,
          promises: form.promises.filter(({ isMine }) => isMine).map(({ what }) => what),
          from,
        })}
      />
    </div>
  );
}

/** The notes as they were written, to read before the next round. Empty parts are left out. */
function Reading({
  form,
  isJustSaved,
  onEdit,
}: {
  form: Form;
  isJustSaved: boolean;
  onEdit: () => void;
}) {
  const asked = form.questions.filter(({ text }) => text.trim());
  const promises = form.promises.filter(({ what }) => what.trim());
  const said = [
    ['What went well', form.wentWell],
    ['What you would do differently', form.wouldChange],
    ['What you learned about the job, the team or the pay', form.learned],
  ].filter(([, text]) => text?.trim());
  const isEmpty = asked.length === 0 && promises.length === 0 && said.length === 0;
  return (
    <div className={styles.read} data-testid="debrief-read">
      <header>
        <p>{form.met.trim() ? `You spoke with ${form.met.trim()}` : 'Only you see these notes'}</p>
        <span role="status">{isJustSaved ? 'Saved' : null}</span>
        <Button data-edit="" onClick={onEdit}>
          <Icon name="edit" size="sm" />
          Edit
        </Button>
      </header>
      {isEmpty ? (
        <section>
          <p>Nothing is written down yet. Press Edit and start with what they asked.</p>
        </section>
      ) : null}
      {asked.length > 0 ? (
        <section>
          <h2>What they asked</h2>
          <ol>
            {asked.map(({ key, text, went }) => (
              <li key={key}>
                <p>{text}</p>
                <b data-went={went}>{WENT_LABEL[went]}</b>
                {went === 'badly' && text.trim().length >= 5 ? (
                  <PractiseThis question={text.trim()} />
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {said.map(([title, text]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{text}</p>
        </section>
      ))}
      {promises.length > 0 ? (
        <section>
          <h2>What was promised</h2>
          <ul>
            {promises.map(({ key, isMine, what, dueOn }) => (
              <li key={key}>
                <p>
                  <strong>{isMine ? 'You' : 'They'}:</strong> {what}
                </p>
                {dueOn ? <time dateTime={dueOn}>{writeNearDay(dueOn)}</time> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className={styles.part}>
      <h2>{title}</h2>
      {about ? <p>{about}</p> : null}
      {children}
    </section>
  );
}

function PractiseThis({ question }: { question: string }) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        className={styles.practise}
        busy={pending}
        onClick={() =>
          run(
            () =>
              startPracticeAction({
                kind: 'mixed',
                count: 1,
                isVoice: true,
                ownQuestion: question,
              }),
            ({ sessionId }) => router.push(`/prep/practice/${sessionId}/live`),
          )
        }
      >
        <Icon name="mic" size="sm" />
        Practise it
      </Button>
      <Problem error={error} />
    </>
  );
}

/** The mail as it would arrive. It writes itself from the notes until they change it by hand. */
function Thanks({
  id,
  mail,
  liked,
  onLiked,
  canReply,
}: {
  id: number | null;
  mail: string;
  liked: string;
  /** Null while the notes are read: what they liked is in the mail already. */
  onLiked: ((liked: string) => void) | null;
  canReply: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const [own, setOwn] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const text = own ?? mail;
  return (
    <aside className={styles.thanks}>
      <h2>Your thank-you mail</h2>
      <p>Best within a day. It writes itself from your notes.</p>
      {onLiked ? (
        <Field
          name="liked"
          label="Something they told you that you liked"
          placeholder="how the team tests with real merchants"
          maxLength={LIMITS.liked}
          value={liked}
          onChange={(event) => onLiked(event.target.value)}
        />
      ) : null}
      <div className={styles.paper}>
        <textarea
          aria-label="Thank-you mail"
          value={text}
          maxLength={2000}
          onChange={(event) => {
            setOwn(event.target.value);
            setCopied(null);
          }}
        />
      </div>
      <Problem error={error} />
      <div className={styles.adds}>
        {canReply && id !== null ? (
          <Button
            variant="primary"
            busy={pending}
            onClick={() =>
              run(
                () => draftThanksAction(id, text),
                ({ pitchId }) => router.push(`/messages/${pitchId}`),
              )
            }
          >
            Use as my reply
          </Button>
        ) : null}
        <Button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied('yes');
            } catch {
              setCopied('no');
            }
          }}
        >
          <Icon name={copied === 'yes' ? 'check' : 'copy'} size="sm" />
          {copied === 'yes' ? 'Copied' : 'Copy'}
        </Button>
        {own !== null ? (
          <Button variant="ghost" onClick={() => setOwn(null)}>
            Write it from my notes
          </Button>
        ) : null}
      </div>
      <p role="status">
        {copied === 'no' ? 'Your browser did not allow copying. Select the text instead.' : null}
      </p>
    </aside>
  );
}
