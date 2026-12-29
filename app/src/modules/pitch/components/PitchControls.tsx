'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  addPitchRecipientAction,
  approvePitchAction,
  choosePitchPersonAction,
  otherPitchPeopleAction,
  recheckPitchAction,
  removePitchRecipientAction,
  restorePitchVersionAction,
  retryPitchAction,
  savePitchDocumentAction,
  setPitchSizeAction,
  setPitchVoiceIntroAction,
  startPitchAction,
} from '@/app/actions/pitches';
import { reach } from '@/components/forms';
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
import { DIRECT_READING_LABEL, DRAFTING_STEPS } from '../format';
import { SIZE_TIER_LABELS } from '../recipients';
import { SIZE_TIERS, type DocKind, type PitchStage, type SizeTier } from '../schema';
import { DOC_LABELS, DOC_LIMITS, type OtherPerson } from '../types';
import styles from './pitch.module.css';
import { useWorkspace } from './Workspace';

type Result = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and re-read the screen when it worked. */
function useRun() {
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

function Problem({ error }: { error: string | null }) {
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

/** On the first step, once they have seen who it goes to: write it now. */
export function WritePitchButton({ roleId }: { roleId: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="primary"
      busy={pending}
      onClick={() =>
        start(async () => {
          const result = await reach(() => startPitchAction(roleId));
          if (!result.ok) toast(result.error);
          else router.replace(`/pitches/${result.pitchId}`);
        })
      }
    >
      Write my pitch
    </Button>
  );
}

const POLL_MS = 1500;
const SLOW_AFTER_MS = 3 * 60 * 1000;

interface Polled {
  status: string;
  stage: PitchStage;
  checkStatus: string;
}

/** Ask the server where the pitch has got to until `done` says to stop, then re-read the screen. */
function usePitchStatus(pitchId: number, done: (polled: Polled) => boolean): Polled | null {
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
      if (!stopped) timer = setTimeout(check, POLL_MS);
    };
    timer = setTimeout(check, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // `done` is a fresh function each render; the poll is tied to the pitch alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pitchId, router]);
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
}: {
  pitchId: number;
  stage: PitchStage;
  startedAtMs: number;
  companyName: string;
  roleTitle: string;
  /** There is no job post to read. */
  isDirect: boolean;
}) {
  const { arrive } = useWorkspace();
  const latest = usePitchStatus(pitchId, (polled) => {
    if (polled.status === 'needs_review') arrive();
    return polled.status !== 'drafting';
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
  const steps = DRAFTING_STEPS.map((step) =>
    isDirect && step.stage === 'research' ? { ...step, label: DIRECT_READING_LABEL } : step,
  );
  const at = steps.findIndex((step) => step.stage === stage);
  const waited = now === null ? 0 : Math.max(0, now - startedAtMs);
  const isSlow = waited > SLOW_AFTER_MS;
  const sources = [
    { key: 'profile', icon: 'user', name: 'Your confirmed profile' } as const,
    ...(isDirect ? [] : [{ key: 'post', icon: 'text', name: 'The job post' } as const]),
    { key: 'site', icon: 'link', name: `${companyName}’s own website` } as const,
  ];
  return (
    <section
      className={styles.writing}
      data-stage={stage}
      data-testid="pitch-progress"
      aria-label="Drafting your pitch"
    >
      <div className={styles.draft} aria-hidden="true">
        {/* The words of the draft are kept only once every claim is checked: until then, whose it is. */}
        <p className={styles.draftFor}>
          {roleTitle}
          <span>{companyName}</span>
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
              : 'Usually a minute or two. You can leave: the draft will be under Applications.'}
            {/* Read out once a second it would be noise. */}
            {now === null ? null : (
              <span aria-hidden="true"> {clock(Math.floor(waited / 1000))}</span>
            )}
          </p>
        </div>
        <ul className={styles.sourceCards} aria-label="Written only from">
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

export function RetryPitchButton({ pitchId }: { pitchId: number }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button variant="primary" busy={pending} onClick={() => run(() => retryPitchAction(pitchId))}>
        Write it again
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

const BODY_LABEL: Record<DocKind, string> = {
  email: 'Email text',
  case_study: 'Case study text',
  resume: 'Resume text',
};

/**
 * A document of the pitch: the read view (made on the server) with an Edit button, the editor,
 * and the version history with restore. The email stands open; the two files under it open on a
 * press, and stay in the page, so that an open editor is not lost.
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
  children,
}: {
  pitchId: number;
  kind: DocKind;
  title: string | null;
  body: string;
  subtitle: string;
  /** Sentences in it that are not backed or not checked. */
  toCheck: number;
  versions: VersionLine[];
  canEdit: boolean;
  /** The read view. */
  children: ReactNode;
}) {
  const { pending, error, run, setError } = useRun();
  const workspace = useWorkspace();
  const [editing, setIsEditing] = useState(false);
  const setEditing = (value: boolean) => {
    setIsEditing(value);
    workspace.setEditing(kind, value);
  };
  const [draftTitle, setDraftTitle] = useState(title ?? '');
  const [draftBody, setDraftBody] = useState(body);
  const label = DOC_LABELS[kind];
  const current = versions[0]?.versionNo;

  const open = () => {
    setDraftTitle(title ?? '');
    setDraftBody(body);
    setError(null);
    setEditing(true);
  };
  const save = () =>
    run(
      () =>
        savePitchDocumentAction(pitchId, kind, {
          title: kind === 'resume' ? null : draftTitle,
          body: draftBody,
        }),
      () => setEditing(false),
    );

  const isEmail = kind === 'email';
  const isOpen = isEmail || workspace.open.includes(kind);
  const count =
    toCheck > 0 ? (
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
            <Icon name="down" size="sm" />
          </button>
        </h3>
      )}
      <div id={`words-${kind}`} hidden={!isOpen}>
        <div className={styles.docBar}>
          {isEmail ? <h3 className="visually-hidden">{label}</h3> : null}
          <p className={styles.small}>
            {subtitle}
            {isEmail ? count : null}
          </p>
          {!editing && canEdit ? (
            <Button size="sm" variant="quiet" onClick={open}>
              <Icon name="edit" size="sm" />
              Edit<span className="visually-hidden"> {label.toLowerCase()}</span>
            </Button>
          ) : null}
        </div>
        {editing ? (
          <form
            className={styles.editor}
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            {kind !== 'resume' ? (
              <Field
                name="title"
                label={kind === 'email' ? 'Subject' : 'Title'}
                value={draftTitle}
                maxLength={DOC_LIMITS.title}
                onChange={(event) => setDraftTitle(event.target.value)}
              />
            ) : null}
            <TextAreaField
              name="body"
              label={BODY_LABEL[kind]}
              value={draftBody}
              maxLength={DOC_LIMITS[kind]}
              className={kind === 'resume' ? styles.mono : undefined}
              onChange={(event) => setDraftBody(event.target.value)}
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
              <Button variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            {children}
            <div className={styles.docFoot}>
              <details className={styles.history}>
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

/** The candidate says how big the company is, when we do not know. */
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
  // Asked until it is answered; after that one line, unless this visit is where it was asked.
  const [isOpen, setIsOpen] = useState(tier === null);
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
  if (!isOpen && chosen) {
    return (
      <p className={styles.sizeLine} data-testid="size-line">
        <span>{SIZE_TIER_LABELS[chosen]}</span>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setIsOpen(true)}>
          Change<span className="visually-hidden"> the company’s size</span>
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
      <p className={styles.small}>
        {chosen ? '' : 'We could not tell, and we do not guess. '}It decides who gets the first
        email.
      </p>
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
            : 'Leave it empty and we look for one. You see where it came from before you approve.'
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
// Voice intro and approval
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

export function ApproveButton({
  pitchId,
  disabled,
  isSecond = false,
}: {
  pitchId: number;
  disabled: boolean;
  /** Email is the other way to send this one: applying through Rolish is the main button. */
  isSecond?: boolean;
}) {
  const { pending, error, run } = useRun();
  const isEditing = useWorkspace().editing.length > 0;
  return (
    <div className={styles.approve}>
      <Button
        variant={isSecond ? 'outline' : 'primary'}
        busy={pending}
        disabled={disabled || isEditing}
        onClick={() => run(() => approvePitchAction(pitchId))}
      >
        {isSecond ? 'Approve for email' : 'Approve this pitch'}
      </Button>
      {isEditing ? <p className={styles.small}>Save or cancel your edit first.</p> : null}
      <Problem error={error} />
    </div>
  );
}
