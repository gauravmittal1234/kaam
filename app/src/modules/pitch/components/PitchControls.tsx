'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  addPitchRecipientAction,
  choosePitchPersonAction,
  otherPitchPeopleAction,
  putPitchRecipientFirstAction,
  recheckPitchAction,
  removePitchRecipientAction,
  restorePitchVersionAction,
  retryPitchAction,
  savePitchDocumentAction,
  setPitchSizeAction,
  setPitchVoiceIntroAction,
} from '@/app/actions/pitches';
import { reach } from '@/components/forms';
import { unsavedAt, useUnsaved } from '@/components/forms/unsaved';
import { UnsavedBack, UnsavedNote } from '@/components/forms/UnsavedNote';
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  useToast,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { withOpening, type Texts } from '@/lib/unsaved';
import { DIRECT_READING_LABEL, DRAFTING_STEPS } from '../format';
import { markOpened } from '../read-marks';
import { SIZE_TIER_LABELS } from '../recipients';
import { SIZE_TIERS, type DocKind, type PitchStage, type SizeTier, type Writer } from '../schema';
import { DOC_LABELS, DOC_LIMITS, type OtherPerson } from '../types';
import styles from './pitch.module.css';
import { OpenedMark, useWorkspace } from './Workspace';

type Result = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and re-read the screen when it worked. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<Result>, after?: () => void) => {
    setError(null);
    start(async () => {
      const result = await reach(action);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      after?.();
      router.refresh();
    });
  };
  return { pending, error, run, setError };
}

export function Problem({ error }: { error: string | null }) {
  return (
    <p role="alert" className={styles.formError} hidden={!error}>
      {error}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Starting, progress and retry
// ---------------------------------------------------------------------------

/** "Start pitch" for a role, or a link to the pitch or application they already have for it. */
export function StartPitchButton({
  roleId,
  roleTitle,
  pitchId,
  isApplied = false,
  size = 'sm',
  variant = 'outline',
}: {
  roleId: number;
  roleTitle: string;
  pitchId: number | null;
  /** They applied with it through Rolish: the application is what there is to open. */
  isApplied?: boolean;
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  // A new one opens on the step that says who it goes to: nothing is written before that is read.
  const { href, label } =
    pitchId === null
      ? { href: `/pitches/new?role=${roleId}`, label: 'Start pitch' }
      : isApplied
        ? { href: `/tracker/${pitchId}`, label: 'Open application' }
        : { href: `/pitches/${pitchId}`, label: 'Open pitch' };
  return (
    <ButtonLink href={href} size={size} variant={variant}>
      {label}
      <span className="visually-hidden"> for {roleTitle}</span>
    </ButtonLink>
  );
}

const POLL_MS = 1500;
const SLOW_AFTER_MS = 6 * 60 * 1000;

interface Polled {
  status: string;
  stage: PitchStage;
  checkStatus: string;
  /** When the last refused draft of their own AI came in. */
  heldAt: number | null;
}

/**
 * Ask the server where the pitch has got to until `done` says to stop, then re-read the screen.
 * `since` starts the asking again after that, for a page that goes on waiting.
 */
export function usePitchStatus(
  pitchId: number,
  done: (polled: Polled) => boolean,
  { everyMs = POLL_MS, since = 0 }: { everyMs?: number; since?: number } = {},
): Polled | null {
  const router = useRouter();
  const [latest, setLatest] = useState<Polled | null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch(`/api/pitches/${pitchId}/status`, { cache: 'no-store' });
        if (response.status === 401 || response.status === 404) {
          router.refresh();
          return;
        }
        if (response.ok) {
          const polled = (await response.json()) as Polled;
          if (stopped) return;
          if (done(polled)) {
            router.refresh();
            return;
          }
          setLatest(polled);
        }
      } catch {
        // A dropped request is fine: ask again.
      }
      if (!stopped) timer = setTimeout(check, everyMs);
    };
    timer = setTimeout(check, everyMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // `done` is a fresh function each render; the poll is tied to the pitch alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitchId, router, everyMs, since]);
  return latest;
}

/** What a pitch is written from, and what is happening to it at each step the server reports. */
function sourceNote(source: 'profile' | 'post' | 'site', stage: PitchStage): string {
  if (stage === 'queued') return 'Up next';
  if (stage === 'research') return source === 'profile' ? 'Ready' : 'Being read';
  // The server does not say whether a site let itself be read.
  if (source === 'site') return 'Used where it could be read';
  return stage === 'writing' ? 'In use' : 'Claims checked against it';
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Shown while the pitch is being drafted. Moves on by itself when the draft is ready. */
export function PitchProgress({
  pitchId,
  stage: loaded,
  startedAtMs,
  companyName,
  roleTitle,
  isDirect,
  isForOwnAi,
}: {
  pitchId: number;
  stage: PitchStage;
  startedAtMs: number;
  companyName: string;
  roleTitle: string;
  /** There is no job post to read. */
  isDirect: boolean;
  /** Only the reading is ours: then the person's own AI writes. */
  isForOwnAi: boolean;
}) {
  const { arrive } = useWorkspace();
  const latest = usePitchStatus(pitchId, (polled) => {
    if (polled.status === 'needs_review') arrive();
    return polled.status !== 'drafting' || polled.stage === 'waiting';
  });
  // Known only in the browser: the page itself is made on the server.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const stage = latest?.stage ?? loaded;
  const steps = DRAFTING_STEPS.slice(0, isForOwnAi ? 2 : undefined).map((step) =>
    isDirect && step.stage === 'research' ? { ...step, label: DIRECT_READING_LABEL } : step,
  );
  const at = steps.findIndex((step) => step.stage === stage);
  const waited = now === null ? 0 : Math.max(0, now - startedAtMs);
  const isSlow = waited > SLOW_AFTER_MS;
  const sources = [
    { key: 'profile', icon: 'user', name: 'Your confirmed profile' } as const,
    ...(isDirect ? [] : [{ key: 'post', icon: 'text', name: 'The job post' } as const]),
    { key: 'site', icon: 'link', name: `${shownName(companyName)}’s own website` } as const,
  ];
  return (
    <section
      className={styles.writing}
      data-stage={stage}
      data-testid="pitch-progress"
      aria-label={isForOwnAi ? 'Getting it ready for your AI' : 'Drafting your pitch'}
    >
      <div className={styles.draft} aria-hidden="true">
        {/* The words of the draft are kept only once every claim is checked: until then, whose it is. */}
        <p className={styles.draftFor}>
          {roleTitle}
          <span>{shownName(companyName)}</span>
        </p>
        <div className={styles.draftHead}>
          <i />
          <i />
        </div>
        <div className={styles.draftLines}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((line) => (
            <i key={line} />
          ))}
        </div>
      </div>
      <div className={styles.writingSide}>
        <div>
          <p className={styles.writingNow} role="status" aria-live="polite">
            {steps[at]?.label ?? 'Drafting your pitch'}
          </p>
          <ol className={styles.steps} aria-label="Steps">
            {steps.map((step, index) => (
              <li
                key={step.stage}
                data-state={index < at ? 'done' : index === at ? 'now' : 'next'}
                aria-current={index === at ? 'step' : undefined}
              >
                <span className="visually-hidden">
                  {step.label}
                  {index < at ? ' (done)' : ''}
                </span>
              </li>
            ))}
          </ol>
          <p className={styles.small}>
            {isSlow
              ? 'This is taking longer than usual. It is still running; you can leave this page and come back.'
              : isForOwnAi
                ? 'Usually under a minute. Then your AI has all it needs to write.'
                : 'Usually three or four minutes: the case study is a long one. You can leave: the draft will be under Applications.'}
            {/* Read out once a second it would be noise. */}
            {now === null ? null : (
              <span aria-hidden="true"> {clock(Math.floor(waited / 1000))}</span>
            )}
          </p>
        </div>
        <ul
          className={styles.sourceCards}
          aria-label={isForOwnAi ? 'What your AI is given' : 'Written only from'}
        >
          {sources.map((source) => (
            <li key={source.key} data-source={source.key}>
              <Icon name={source.icon} />
              <div>
                <b>{source.name}</b>
                <span>{sourceNote(source.key, stage)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Watches a re-check and re-reads the screen when it ends. */
export function RecheckRunning({ pitchId }: { pitchId: number }) {
  usePitchStatus(pitchId, (polled) => polled.checkStatus !== 'running');
  return (
    <p className={`${styles.notice} ${styles.info}`} role="status" data-testid="recheck-running">
      <Icon name="search" size="sm" />
      <span>
        Checking every claim against its source again. This takes under a minute, and this page
        updates by itself.
      </span>
    </p>
  );
}

/** Try again, with whoever was to write it. Or let the other one do it. */
export function RetryPitchButton({ pitchId, writer }: { pitchId: number; writer: Writer }) {
  const { pending, error, run } = useRun();
  const other = writer === 'own_ai' ? 'rolish' : 'own_ai';
  return (
    <>
      <Button variant="primary" busy={pending} onClick={() => run(() => retryPitchAction(pitchId))}>
        {writer === 'own_ai' ? 'Try again' : 'Write it again'}
      </Button>
      <Button
        variant="quiet"
        disabled={pending}
        onClick={() => run(() => retryPitchAction(pitchId, other))}
      >
        {other === 'own_ai' ? 'Use my own AI' : 'Let Rolish write it'}
      </Button>
      <Problem error={error} />
    </>
  );
}

export function RecheckButton({ pitchId, label }: { pitchId: number; label: string }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button size="sm" busy={pending} onClick={() => run(() => recheckPitchAction(pitchId))}>
        {label}
      </Button>
      <Problem error={error} />
    </>
  );
}

// ---------------------------------------------------------------------------
// One document: read, edit, history
// ---------------------------------------------------------------------------

export interface VersionLine {
  versionNo: number;
  /** "Version 2 · you · 26 Dec, 1:05 pm", made on the server. */
  label: string;
  note: string | null;
}

export const BEHIND =
  'This was changed somewhere else after you began, so nothing is saved yet. Your words are still here. Press Save again to use them; the other version stays in the version history.';

const BODY_LABEL: Record<DocKind, string> = {
  email: 'Email text',
  case_study: 'Case study text',
  resume: 'Resume text',
};

/**
 * A document of the pitch: the read view (made on the server) with an Edit button, the editor,
 * and the version history with restore. The email stands open; the two files under it open on a
 * press, and stay in the page.
 *
 * What is typed is kept in this browser as it is typed, so leaving the page loses nothing: the
 * editor opens again with it. Where a newer version was saved since, it waits beside that one
 * until the person says what they want.
 */
export function DocumentPanel({
  pitchId,
  kind,
  title,
  body,
  subtitle,
  toCheck,
  versions,
  canEdit,
  isEditedInPlace = false,
  children,
}: {
  pitchId: number;
  kind: DocKind;
  title: string | null;
  body: string;
  subtitle: ReactNode;
  /** Sentences in it that are not backed or not checked. */
  toCheck: number;
  versions: VersionLine[];
  canEdit: boolean;
  /** Its parts are changed where they stand: no editor for the whole of it here. */
  isEditedInPlace?: boolean;
  /** The read view. */
  children: ReactNode;
}) {
  const { pending, error, run, setError } = useRun();
  const router = useRouter();
  const toast = useToast();
  const workspace = useWorkspace();
  const { kept, keep, drop } = useUnsaved(`pitch:${pitchId}:${kind}`);
  const [editing, setIsEditing] = useState(false);
  const { setEditing: tellEditing, setOpen } = workspace;
  const setEditing = useCallback(
    (value: boolean) => {
      setIsEditing(value);
      tellEditing(kind, value);
    },
    [kind, tellEditing],
  );
  const [draftTitle, setDraftTitle] = useState(title ?? '');
  const [draftBody, setDraftBody] = useState(body);
  /** A save was refused because of what is missing, and for which box. */
  const [missing, setMissing] = useState<'title' | 'body' | null>(null);
  /** When the words in the editor were typed on an earlier visit. */
  const [backFrom, setBackFrom] = useState<string | null>(null);
  const label = DOC_LABELS[kind];
  const current = versions[0]?.versionNo;
  /** The version the words in the editor were begun from. */
  const [begunFrom, setBegunFrom] = useState(current);
  const form = useRef<HTMLFormElement>(null);
  /** Somebody saved a newer one while this was open. It has been said, so the next save counts. */
  const [isBehind, setIsBehind] = useState(false);
  if (isBehind && begunFrom !== current) {
    setIsBehind(false);
    setBegunFrom(current);
  }

  // Who gets the email can change while it is being edited, and its greeting with them.
  const opening = body.split('\n')[0] ?? '';
  const [lastOpening, setLastOpening] = useState(opening);
  if (lastOpening !== opening) {
    setLastOpening(opening);
    if (editing) setDraftBody(withOpening(draftBody, lastOpening, opening));
  }

  const change = (nextTitle: string, nextBody: string) => {
    setDraftTitle(nextTitle);
    setDraftBody(nextBody);
    setMissing(null);
    if (nextTitle === (title ?? '') && nextBody === body) drop();
    else keep({ title: nextTitle, body: nextBody, opening }, String(begunFrom ?? ''));
  };
  const open = () => {
    setDraftTitle(title ?? '');
    setDraftBody(body);
    setBegunFrom(current);
    setBackFrom(null);
    setMissing(null);
    setError(null);
    setEditing(true);
  };
  /** Into the editor with what was typed before. */
  const goOn = useCallback(
    (texts: Texts, when: string) => {
      setDraftTitle(texts.title ?? '');
      setDraftBody(withOpening(texts.body ?? '', texts.opening ?? opening, opening));
      setBegunFrom(current);
      setBackFrom(when);
      setError(null);
      setOpen(kind, true);
      setEditing(true);
    },
    [current, kind, opening, setEditing, setError, setOpen],
  );
  // Asked once, as soon as the browser has answered and the words may be changed.
  const hasLooked = useRef(false);
  const isKeptNewest = kept ? kept.base === String(current ?? '') : false;
  useEffect(() => {
    if (kept === undefined || !canEdit || isEditedInPlace || hasLooked.current) return;
    const timer = setTimeout(() => {
      hasLooked.current = true;
      if (kept && isKeptNewest) goOn(kept.texts, unsavedAt(kept));
    });
    return () => clearTimeout(timer);
  }, [kept, canEdit, isEditedInPlace, isKeptNewest, goOn]);

  const cancel = () => {
    const words = kept ?? null;
    drop();
    setEditing(false);
    if (!words) return;
    toast('Your changes were dropped.', {
      duration: 10_000,
      action: {
        label: 'Undo',
        onPress: () => {
          keep(words.texts, words.base);
          goOn(words.texts, unsavedAt(words));
        },
      },
    });
  };
  const save = () => {
    const isTitleMissing = kind !== 'resume' && draftTitle.trim() === '';
    if (isTitleMissing || draftBody.trim() === '') {
      setMissing(isTitleMissing ? 'title' : 'body');
      form.current
        ?.querySelector<HTMLElement>(isTitleMissing ? '[name="title"]' : '[name="body"]')
        ?.focus();
      return;
    }
    run(
      async () => {
        const result = await reach(() =>
          savePitchDocumentAction(pitchId, kind, {
            title: kind === 'resume' ? null : draftTitle,
            body: draftBody,
            fromVersion: begunFrom,
          }),
        );
        if (!result.ok || !result.isBehind) return result;
        router.refresh();
        setIsBehind(true);
        return { ok: false, error: BEHIND };
      },
      () => {
        drop();
        setEditing(false);
      },
    );
  };

  const isEmail = kind === 'email';
  const isOpen = isEmail || workspace.open.includes(kind);
  useEffect(() => {
    if (isOpen && !isEmail && current) markOpened(pitchId, kind, current);
  }, [isOpen, isEmail, current, pitchId, kind]);
  // The line above the email says how many already.
  const count =
    !isEmail && toCheck > 0 ? (
      <span className={styles.tabCount}>
        {toCheck}
        <span className="visually-hidden"> to check</span>
      </span>
    ) : null;
  return (
    <section
      id={`doc-${kind}`}
      className={styles.doc}
      data-testid={`doc-${kind}`}
      aria-label={label}
    >
      {isEmail ? null : (
        <h3 className={styles.docName}>
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={`words-${kind}`}
            onClick={() => workspace.setOpen(kind, !isOpen)}
          >
            <Icon name="file" size="sm" />
            {label}
            {count}
            <OpenedMark kind={kind} />
            <Icon name="down" size="sm" />
          </button>
        </h3>
      )}
      <div id={`words-${kind}`} hidden={!isOpen}>
        <div className={styles.docBar}>
          {isEmail ? <h3 className="visually-hidden">{label}</h3> : null}
          <p className={styles.small}>{subtitle}</p>
          {/* With changes waiting, the first thing is what becomes of them. */}
          {!editing && !kept && canEdit && !isEditedInPlace ? (
            <Button size="sm" variant="quiet" onClick={open}>
              <Icon name="edit" size="sm" />
              Edit<span className="visually-hidden"> {label.toLowerCase()}</span>
            </Button>
          ) : null}
        </div>
        {kept && !editing && !isEditedInPlace ? (
          <UnsavedNote
            when={unsavedAt(kept)}
            what={`the ${label.toLowerCase()}`}
            text={[kept.texts.title, kept.texts.body].filter(Boolean).join('\n\n')}
            isOlder={!isKeptNewest}
            onOpen={canEdit ? () => goOn(kept.texts, unsavedAt(kept)) : null}
            onDrop={drop}
          />
        ) : null}
        {editing ? (
          <form
            ref={form}
            noValidate
            className={styles.editor}
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            {backFrom && kept ? <UnsavedBack when={backFrom} /> : null}
            {kind !== 'resume' ? (
              <Field
                name="title"
                label={kind === 'email' ? 'Subject' : 'Title'}
                value={draftTitle}
                maxLength={DOC_LIMITS.title}
                error={
                  missing === 'title'
                    ? kind === 'email'
                      ? 'The email needs a subject.'
                      : 'The case study needs a title.'
                    : null
                }
                onChange={(event) => change(event.target.value, draftBody)}
              />
            ) : null}
            <TextAreaField
              name="body"
              label={BODY_LABEL[kind]}
              value={draftBody}
              maxLength={DOC_LIMITS[kind]}
              className={kind === 'resume' ? styles.mono : undefined}
              error={missing === 'body' ? 'This cannot be empty.' : null}
              onChange={(event) => change(draftTitle, event.target.value)}
              hint={
                kind === 'resume'
                  ? 'You can re-order and re-word. A new employer, title, date, skill or number is refused: add it to your profile first.'
                  : 'Sentences you add or change are marked “not checked” until you ask for a re-check.'
              }
            />
            <Problem error={error} />
            <div className={styles.row}>
              <Button type="submit" variant="primary" busy={pending}>
                Save<span className="visually-hidden"> {label.toLowerCase()}</span>
              </Button>
              <Button variant="ghost" disabled={pending} onClick={cancel}>
                {kept ? 'Drop my changes' : 'Cancel'}
              </Button>
            </div>
          </form>
        ) : (
          <>
            {children}
            <div className={styles.docFoot}>
              {/* One version is no history: a phone leaves it out. */}
              <details className={styles.history} data-only={versions.length < 2 || undefined}>
                <summary>
                  Version history ({versions.length})
                  <span className="visually-hidden"> of the {label.toLowerCase()}</span>
                </summary>
                <ol>
                  {versions.map((version) => (
                    <li key={version.versionNo}>
                      <span>
                        {version.label}
                        {version.note ? <span> · {version.note}</span> : null}
                        {version.versionNo === current ? <span> · current</span> : null}
                      </span>
                      {version.versionNo !== current && canEdit ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() =>
                            run(() => restorePitchVersionAction(pitchId, kind, version.versionNo))
                          }
                        >
                          Restore
                          <span className="visually-hidden">
                            {' '}
                            version {version.versionNo} of the {label.toLowerCase()}
                          </span>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </details>
              <Problem error={error} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Recipients
// ---------------------------------------------------------------------------

/** Whoever has the copy gets the email, and whoever had the email gets the copy. */
export function SwapFirstButton({
  pitchId,
  recipientId,
  name,
  disabled,
}: {
  pitchId: number;
  recipientId: number;
  name: string;
  disabled: boolean;
}) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        busy={pending}
        disabled={disabled}
        data-testid="put-first"
        onClick={() =>
          run(
            () => putPitchRecipientFirstAction(pitchId, recipientId),
            () => toast(`The email goes to ${name} now.`),
          )
        }
      >
        Swap To and Copy<span className="visually-hidden">: send it to {name}</span>
      </Button>
      <Problem error={error} />
    </>
  );
}

/**
 * How big the company is, where we do not know: it can change who is first. One line that may be
 * left alone, since there is an order without it too.
 */
export function SizePicker({
  pitchId,
  tier,
  disabled,
}: {
  pitchId: number;
  tier: SizeTier | null;
  disabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Shows the choice at once; goes back to what is saved if the server refuses it.
  const [chosen, setChosen] = useState(tier);
  const [isOpen, setIsOpen] = useState(false);
  const choose = (value: SizeTier) => {
    setChosen(value);
    setError(null);
    start(async () => {
      const result = await reach(() => setPitchSizeAction(pitchId, value));
      if (!result.ok) {
        setChosen(tier);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };
  if (!isOpen) {
    return (
      <p className={styles.sizeLine} data-testid="size-line">
        <span>
          {chosen
            ? `${SIZE_TIER_LABELS[chosen]}. The size sets this order.`
            : 'We do not know the company’s size, so named people come first.'}
        </span>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setIsOpen(true)}>
          {chosen ? 'Change' : 'Set the size'}
          {chosen ? <span className="visually-hidden"> the company’s size</span> : null}
        </Button>
      </p>
    );
  }
  return (
    <fieldset className={styles.sizes} disabled={disabled} aria-busy={pending || undefined}>
      <legend>How many people work at this company?</legend>
      <div className={styles.sizeRow}>
        {SIZE_TIERS.map((value) => (
          <label key={value} className={styles.sizeChoice}>
            <input
              type="radio"
              name="size-tier"
              value={value}
              checked={chosen === value}
              onChange={() => choose(value)}
            />
            <span className="visually-hidden">{SIZE_TIER_LABELS[value]}</span>
            <span aria-hidden="true">{SIZE_SHORT[value]}</span>
          </label>
        ))}
      </div>
      <p className={styles.small}>In a small company the founder gets the first email.</p>
      <Problem error={error} />
    </fieldset>
  );
}

const SIZE_SHORT: Record<SizeTier, string> = {
  small: 'Under 50',
  mid: '50 to 500',
  large: 'Over 500',
};

const PERSON_TYPES = [
  ['hiring_manager', 'Hiring manager'],
  ['recruiter', 'Recruiter or HR'],
  ['founder', 'Founder'],
] as const;

export function AddRecipientForm({
  pitchId,
  disabled,
  isFinderOff,
}: {
  pitchId: number;
  disabled: boolean;
  /** No address can be looked up, so none is promised. */
  isFinderOff: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  const toast = useToast();
  const [type, setType] = useState<string>('hiring_manager');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const close = () => {
    setIsOpen(false);
    setFullName('');
    setEmail('');
    requestAnimationFrame(() => opener.current?.focus());
  };
  if (!isOpen) {
    return (
      <div>
        <Button ref={opener} size="sm" disabled={disabled} onClick={() => setIsOpen(true)}>
          <Icon name="plus" size="sm" />
          Add someone
        </Button>
      </div>
    );
  }
  return (
    <form
      className={styles.addForm}
      aria-label="Add someone to write to"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await reach(() =>
            addPitchRecipientAction(pitchId, { type, fullName, email }),
          );
          if (result.ok) {
            close();
            if (!result.hasEmail) {
              toast('Saved the name. No address was found for them: add one if you have it.');
            }
          }
          return result;
        });
      }}
    >
      <SelectField
        name="type"
        label="Who is this?"
        value={type}
        disabled={disabled}
        autoFocus
        onChange={(event) => setType(event.target.value)}
      >
        {PERSON_TYPES.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <Field
        name="fullName"
        label="Their name"
        value={fullName}
        maxLength={120}
        required
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => setFullName(event.target.value)}
      />
      <Field
        name="email"
        type="email"
        label="Their work email, if you know it"
        value={email}
        maxLength={255}
        disabled={disabled}
        autoComplete="off"
        onChange={(event) => setEmail(event.target.value)}
        hint={
          isFinderOff
            ? undefined
            : 'Leave it empty and we look for one. You see where it came from before you send.'
        }
      />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" variant="outline" busy={pending} disabled={disabled}>
          Add this person
        </Button>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Another person the finder already has for the same place. Looking costs nothing. */
export function SomeoneElse({
  pitchId,
  type,
  disabled,
}: {
  pitchId: number;
  type: string;
  disabled: boolean;
}) {
  const { pending, error, run } = useRun();
  const [others, setOthers] = useState<OtherPerson[] | null>(null);
  if (!others) {
    return (
      <>
        <Button
          size="sm"
          variant="ghost"
          className={styles.elseButton}
          busy={pending}
          disabled={disabled}
          onClick={() =>
            run(async () => {
              const result = await reach(() => otherPitchPeopleAction(pitchId, type));
              if (result.ok) setOthers(result.people);
              return result;
            })
          }
        >
          Someone else
        </Button>
        <Problem error={error} />
      </>
    );
  }
  if (others.length === 0) {
    return (
      <p className={styles.sources}>We know nobody else for this. You can add someone below.</p>
    );
  }
  return (
    <ul className={styles.others} aria-label="Other people you can choose">
      {others.map((person) => (
        <li key={person.personId}>
          <span>
            <b>{person.fullName}</b>, {person.position}
          </span>
          <Button
            size="sm"
            busy={pending}
            disabled={disabled}
            aria-label={`Choose ${person.fullName}`}
            onClick={() =>
              run(
                () => choosePitchPersonAction(pitchId, { type, personId: person.personId }),
                () => setOthers(null),
              )
            }
          >
            Choose
          </Button>
        </li>
      ))}
      <Problem error={error} />
    </ul>
  );
}

export function CopyEmailButton({ text }: { text: string }) {
  const toast = useToast();
  return (
    <div>
      <Button
        size="sm"
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => toast('Copied. Paste it where you want to send it.'),
            () => toast('Your browser did not allow copying. Select the email and copy it.'),
          );
        }}
      >
        <Icon name="copy" size="sm" />
        Copy the email
      </Button>
    </div>
  );
}

export function RemoveRecipientButton({
  pitchId,
  recipientId,
  name,
  disabled,
}: {
  pitchId: number;
  recipientId: number;
  name: string;
  disabled: boolean;
}) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        iconOnly
        busy={pending}
        disabled={disabled}
        aria-label={`Remove ${name}`}
        title="Remove"
        onClick={() => run(() => removePitchRecipientAction(pitchId, recipientId))}
      >
        {pending ? null : <Icon name="x" size="sm" />}
      </Button>
      <Problem error={error} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Voice intro
// ---------------------------------------------------------------------------

export function VoiceIntroToggle({
  pitchId,
  included,
  disabled,
  lengthText,
}: {
  pitchId: number;
  included: boolean;
  disabled: boolean;
  lengthText: string;
}) {
  const { pending, error, run } = useRun();
  return (
    <>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={included}
          disabled={disabled || pending}
          onChange={(event) => run(() => setPitchVoiceIntroAction(pitchId, event.target.checked))}
        />
        <span>
          Include my voice intro ({lengthText})
          <span className={styles.small}>
            The recording on your profile. It plays on the page your email links to.
          </span>
        </span>
      </label>
      <Problem error={error} />
    </>
  );
}
