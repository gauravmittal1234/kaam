'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rewriteAboutTopicAction, savePitchDocumentAction } from '@/app/actions/pitches';
import { reach } from '@/components/forms';
import { unsavedAt, useUnsaved } from '@/components/forms/unsaved';
import { UnsavedBack } from '@/components/forms/UnsavedNote';
import { Button, Field, Icon } from '@/components/ui';
import { StudyDocument } from '@/modules/study/components';
import type { Fit, StudyTopics } from '@/modules/study/draft';
import {
  minutesToRead,
  parseStudy,
  printStudy,
  type Study,
  type StudySection,
} from '@/modules/study/read';
import { DOC_LIMITS, type UnitView } from '../types';
import { BEHIND, Problem, useRun } from './PitchControls';
import { Unit } from './Sheets';
import { StudyPartForm } from './StudyPartForm';
import { useWorkspace } from './Workspace';
import styles from './study-review.module.css';

/** The place of the title among the parts. */
const TITLE = -1;

/**
 * The case study as it will read, with a pencil on each part. A part is changed where it stands;
 * saving it saves the whole document as a new version. What is typed is kept in this browser until
 * it is saved, like the email's.
 */
export function StudyReview({
  pitchId,
  title,
  body,
  units,
  versionNo,
  canEdit,
}: {
  pitchId: number;
  title: UnitView;
  body: string;
  /** What the check found, sentence by sentence. */
  units: UnitView[];
  versionNo: number;
  canEdit: boolean;
}) {
  const study = parseStudy(body);
  const router = useRouter();
  const { pending, error, run, setError } = useRun();
  const { setEditing: tellEditing, setOpen } = useWorkspace();
  const { kept, keep, drop } = useUnsaved(`pitch:${pitchId}:case_study:part`);
  const [open, setOpenPart] = useState<number | null>(null);
  const [begunFrom, setBegunFrom] = useState(versionNo);
  const [isBehind, setIsBehind] = useState(false);
  const [backFrom, setBackFrom] = useState<string | null>(null);
  const [draft, setDraft] = useState<StudySection | null>(null);
  const [draftTitle, setDraftTitle] = useState(title.text);
  const root = useRef<HTMLDivElement>(null);
  /** The pencil to go back to when the form has gone. */
  const [last, setLast] = useState<number | null>(null);

  const edit = useCallback(
    (index: number | null) => {
      setOpenPart(index);
      tellEditing('case_study', index !== null);
    },
    [tellEditing],
  );
  const start = (index: number) => {
    setDraft(study?.sections[index] ?? null);
    setDraftTitle(title.text);
    setBegunFrom(versionNo);
    setIsBehind(false);
    setBackFrom(null);
    setError(null);
    edit(index);
  };
  const close = () => {
    drop();
    setLast(open);
    edit(null);
  };

  // Words from an earlier visit open where they were being typed, once.
  const hasLooked = useRef(false);
  useEffect(() => {
    if (kept === undefined || !canEdit || hasLooked.current) return;
    const timer = setTimeout(() => {
      hasLooked.current = true;
      if (!kept) return;
      const index = Number(kept.texts.index);
      const part = readPart(kept.texts.part);
      const isThere =
        index === TITLE || (part && parseStudy(body)?.sections[index]?.kind === part.kind);
      if (!isThere) {
        drop();
        return;
      }
      setDraft(part);
      setDraftTitle(kept.texts.title ?? '');
      setBackFrom(unsavedAt(kept));
      setBegunFrom(versionNo);
      if (kept.base !== String(versionNo)) setError(BEHIND);
      setOpen('case_study', true);
      edit(index);
    });
    return () => clearTimeout(timer);
  }, [kept, canEdit, body, versionNo, drop, edit, setError, setOpen]);

  useEffect(() => {
    if (open !== null) {
      root.current?.querySelector<HTMLElement>('form :is(input, textarea)')?.focus();
    } else if (last !== null) {
      root.current?.querySelector<HTMLElement>(`[data-part='${last}']`)?.focus();
    }
  }, [open, last]);

  if (!study) return null;

  const save = (next: { title: string; study: Study }) =>
    run(async () => {
      const printed = printStudy(next.study);
      if (printed.length > DOC_LIMITS.case_study)
        return { ok: false, error: 'The case study is too long now. Shorten this part a little.' };
      const result = await reach(() =>
        savePitchDocumentAction(pitchId, 'case_study', {
          title: next.title,
          body: printed,
          // Told once that somebody saved another one since: the next press counts.
          fromVersion: isBehind ? versionNo : begunFrom,
        }),
      );
      if (!result.ok || !result.isBehind) return result;
      router.refresh();
      setIsBehind(true);
      return { ok: false, error: BEHIND };
    }, close);
  const withPart = (index: number, part: StudySection | null): Study => ({
    ...study,
    sections: study.sections.flatMap((section, at) =>
      at !== index ? [section] : part ? [part] : [],
    ),
  });

  const found = new Map(units.map((unit) => [unit.text, unit]));
  const pencil = (index: number, name: string) =>
    canEdit && open === null ? (
      <button
        type="button"
        className={styles.pencil}
        data-part={index}
        aria-label={`Edit ${name}`}
        title={`Edit ${name}`}
        onClick={() => start(index)}
      >
        <Icon name="edit" size="sm" />
      </button>
    ) : null;
  return (
    <div className={styles.review} ref={root} data-testid="case-study-body">
      <div className={styles.title}>
        {study.madeFor ? (
          <p>
            For {study.madeFor} · {minutesToRead(study)} minute read
          </p>
        ) : null}
        {open === TITLE ? (
          <form
            noValidate
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              if (draftTitle.trim() === '') setError('The case study needs a title.');
              else save({ title: draftTitle, study });
            }}
          >
            {backFrom && kept ? <UnsavedBack when={backFrom} /> : null}
            <Field
              name="title"
              label="Title"
              value={draftTitle}
              maxLength={DOC_LIMITS.title}
              onChange={(event) => {
                setDraftTitle(event.target.value);
                keep({ index: String(TITLE), title: event.target.value }, String(begunFrom));
              }}
            />
            <Problem error={error} />
            <div className={styles.buttons}>
              <Button type="submit" variant="primary" busy={pending}>
                Save title
              </Button>
              <Button variant="ghost" disabled={pending} onClick={close}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <h3>
            <Unit unit={title} />
            {pencil(TITLE, 'the title')}
          </h3>
        )}
      </div>
      <StudyDocument
        study={study}
        id="case-study"
        say={(sentence) => {
          const unit = found.get(sentence);
          return unit ? <Unit unit={unit} /> : sentence;
        }}
        frame={(index, part) => {
          const section = study.sections[index];
          if (!section) return part;
          if (open === index && draft)
            return (
              <StudyPartForm
                draft={draft}
                onChange={(next) => {
                  setDraft(next);
                  keep({ index: String(index), part: JSON.stringify(next) }, String(begunFrom));
                }}
                onSave={(part) => save({ title: title.text, study: withPart(index, part) })}
                onCancel={close}
                pending={pending}
                error={error}
                backFrom={backFrom && kept ? backFrom : null}
              />
            );
          return (
            <div className={styles.part} data-dark={section.kind === 'summary' || undefined}>
              {part}
              {pencil(index, `“${section.name}”`)}
            </div>
          );
        }}
      />
    </div>
  );
}

function readPart(raw: string | undefined): StudySection | null {
  try {
    const part = raw ? (JSON.parse(raw) as StudySection) : null;
    return part && Array.isArray(part.lines) ? part : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// What it is about
// ---------------------------------------------------------------------------

const FITS: [
  keyof Pick<StudyTopics['weighed'][number], 'company' | 'role' | 'candidate'>,
  string,
][] = [
  ['company', 'Company'],
  ['role', 'Role'],
  ['candidate', 'You'],
];
const FIT_WORD: Record<Fit, string> = { strong: 'Strong', fair: 'Fair', weak: 'Weak' };

function Fits({ topic }: { topic: StudyTopics['weighed'][number] }) {
  return (
    <dl className={styles.fits}>
      {FITS.map(([key, name]) => (
        <div key={key} data-fit={topic[key]}>
          <dt>{name}</dt>
          <dd>{FIT_WORD[topic[key]]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Why this topic, and the two others that were weighed, each one press and one draft away. */
export function StudyTopicChoice({
  pitchId,
  topics,
  perDay,
  canChange,
  isForOwnAi,
}: {
  pitchId: number;
  topics: StudyTopics;
  /** Drafts a person has in a day: a rewrite is one of them. */
  perDay: number;
  canChange: boolean;
  /** Their own AI writes it, from a new brief. */
  isForOwnAi: boolean;
}) {
  const { pending, error, run } = useRun();
  const [asked, setAsked] = useState<string | null>(null);
  const picked = topics.weighed[topics.picked];
  const others = topics.weighed.filter((topic) => topic !== picked);
  if (!picked || others.length === 0) return null;
  return (
    <details className={styles.topics} data-testid="study-topics">
      <summary>
        <span>
          <b>Why this topic</b>
          {picked.because}
        </span>
        <em>{canChange ? 'Two others you could choose' : 'What else was weighed'}</em>
        <Icon name="down" size="sm" />
      </summary>
      <div className={styles.fitLine}>
        How well “{picked.title}” fits
        <Fits topic={picked} />
      </div>
      <ul>
        {others.map((topic) => (
          <li key={topic.title}>
            <h4>{topic.title}</h4>
            <p>{topic.because}</p>
            <Fits topic={topic} />
            {!canChange ? null : asked === topic.title ? (
              <div className={styles.ask} role="group" aria-label={`Write about ${topic.title}`}>
                <p>
                  {isForOwnAi
                    ? 'You get a new brief about this topic for your AI. '
                    : 'The email and the case study are written again, in a few minutes. '}
                  What you have now stays in the version history. It counts as one of your {perDay}{' '}
                  drafts a day.
                </p>
                <div className={styles.buttons}>
                  <Button
                    size="sm"
                    variant="primary"
                    busy={pending}
                    onClick={() => run(() => rewriteAboutTopicAction(pitchId, topic.title))}
                  >
                    {isForOwnAi ? 'Get the brief' : 'Write it'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setAsked(null)}
                  >
                    Keep this one
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" onClick={() => setAsked(topic.title)}>
                Write it about this instead
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Problem error={error} />
    </details>
  );
}
