'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import {
  addPitchRecipientAction,
  approvePitchAction,
  recheckPitchAction,
  removePitchRecipientAction,
  restorePitchVersionAction,
  retryPitchAction,
  savePitchDocumentAction,
  setPitchSizeAction,
  setPitchVoiceIntroAction,
  startPitchAction,
} from '@/app/actions/pitches';
import {
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  useToast,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui';
import { DRAFTING_STEPS } from '../format';
import { SIZE_TIER_LABELS } from '../recipients';
import { SIZE_TIERS, type DocKind, type PitchStage, type SizeTier } from '../schema';
import { DOC_LABELS, DOC_LIMITS } from '../types';
import styles from './pitch.module.css';

type Result = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and re-read the screen when it worked. */
function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<Result>, after?: () => void) => {
    setError(null);
    start(async () => {
      const result = await action();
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

/** "Start pitch" for a role, or a link to the pitch the candidate already has for it. */
export function StartPitchButton({
  roleId,
  roleTitle,
  pitchId,
  size = 'sm',
  variant = 'outline',
}: {
  roleId: number;
  roleTitle: string;
  pitchId: number | null;
  size?: ButtonSize;
  variant?: ButtonVariant;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  if (pitchId !== null) {
    return (
      <ButtonLink href={`/pitches/${pitchId}`} size={size} variant={variant}>
        Open pitch<span className="visually-hidden"> for {roleTitle}</span>
      </ButtonLink>
    );
  }
  return (
    <Button
      size={size}
      variant={variant}
      busy={pending}
      onClick={() =>
        start(async () => {
          const result = await startPitchAction(roleId);
          if (!result.ok) toast(result.error);
          else router.push(`/pitches/${result.pitchId}`);
        })
      }
    >
      Start pitch<span className="visually-hidden"> for {roleTitle}</span>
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

/** Shown while the pitch is being drafted. Moves on by itself when the draft is ready. */
export function PitchProgress({
  pitchId,
  stage,
  startedAtMs,
}: {
  pitchId: number;
  stage: PitchStage;
  startedAtMs: number;
}) {
  const latest = usePitchStatus(pitchId, (polled) => polled.status !== 'drafting');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const left = Math.max(0, startedAtMs + SLOW_AFTER_MS - Date.now());
    const timer = setTimeout(() => setSlow(true), left);
    return () => clearTimeout(timer);
  }, [startedAtMs]);
  const now = DRAFTING_STEPS.findIndex((step) => step.stage === (latest?.stage ?? stage));
  return (
    <Card>
      <CardHeader
        title="Drafting your pitch"
        subtitle="Only facts from your confirmed profile, the job post and the company’s own website are used."
      />
      <div className={styles.pad} role="status" aria-live="polite" data-testid="pitch-progress">
        <ol className={styles.steps}>
          {DRAFTING_STEPS.map((step, index) => {
            const state = index < now ? 'done' : index === now ? 'now' : 'next';
            return (
              <li key={step.stage} data-state={state}>
                <span className={styles.stepDot} aria-hidden="true">
                  {state === 'done' ? <Icon name="check" size="sm" /> : null}
                </span>
                {step.label}
                {state === 'done' ? <span className="visually-hidden"> (done)</span> : null}
              </li>
            );
          })}
        </ol>
        <p className={styles.small}>
          {slow
            ? 'This is taking longer than usual. It is still running; you can leave this page and come back.'
            : 'This usually takes a minute or two. You can leave this page; the draft will be under Pitches when it is ready.'}
        </p>
      </div>
    </Card>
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
      <div className={styles.row}>
        <Button
          variant="primary"
          busy={pending}
          onClick={() => run(() => retryPitchAction(pitchId))}
        >
          Try again
        </Button>
      </div>
      <Problem error={error} />
    </>
  );
}

export function RecheckButton({ pitchId, label }: { pitchId: number; label: string }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        variant="primary"
        busy={pending}
        onClick={() => run(() => recheckPitchAction(pitchId))}
      >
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
 * A document of the pitch as a card: the read view (made on the server) with an Edit
 * button, the editor, and the version history with restore.
 */
export function DocumentCard({
  pitchId,
  kind,
  title,
  body,
  subtitle,
  versions,
  canEdit,
  children,
}: {
  pitchId: number;
  kind: DocKind;
  title: string | null;
  body: string;
  subtitle: string;
  versions: VersionLine[];
  canEdit: boolean;
  /** The read view. */
  children: ReactNode;
}) {
  const { pending, error, run, setError } = useRun();
  const [editing, setEditing] = useState(false);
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

  return (
    <Card data-testid={`doc-${kind}`} aria-label={label} role="region">
      <CardHeader
        title={label}
        subtitle={subtitle}
        actions={
          !editing && canEdit ? (
            <Button size="sm" variant="quiet" onClick={open}>
              <Icon name="edit" size="sm" />
              Edit<span className="visually-hidden"> {label.toLowerCase()}</span>
            </Button>
          ) : null
        }
      />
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
    </Card>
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
  const choose = (value: SizeTier) => {
    setChosen(value);
    setError(null);
    start(async () => {
      const result = await setPitchSizeAction(pitchId, value);
      if (!result.ok) {
        setChosen(tier);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  };
  return (
    <fieldset className={styles.sizes} disabled={disabled} aria-busy={pending || undefined}>
      <legend>How many people work at this company?</legend>
      {SIZE_TIERS.map((value) => (
        <label key={value} className={styles.sizeChoice}>
          <input
            type="radio"
            name="size-tier"
            value={value}
            checked={chosen === value}
            onChange={() => choose(value)}
          />
          {SIZE_TIER_LABELS[value]}
        </label>
      ))}
      <p className={styles.small}>
        We could not tell from the company’s facts, and we do not guess. Who gets the first email
        depends on this.
      </p>
      <Problem error={error} />
    </fieldset>
  );
}

const PERSON_TYPES = [
  ['hiring_manager', 'Hiring manager'],
  ['recruiter', 'Recruiter or HR who opened the role'],
  ['founder', 'Founder'],
] as const;

export function AddRecipientForm({ pitchId, disabled }: { pitchId: number; disabled: boolean }) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  const [type, setType] = useState<string>('hiring_manager');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  return (
    <form
      className={styles.addForm}
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await addPitchRecipientAction(pitchId, { type, fullName, email });
          if (result.ok) {
            setFullName('');
            setEmail('');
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
        hint="Leave this empty and we will look for a published work address. We never make one up."
      />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" variant="outline" busy={pending} disabled={disabled}>
          Add this person
        </Button>
      </div>
    </form>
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
        busy={pending}
        disabled={disabled}
        onClick={() => run(() => removePitchRecipientAction(pitchId, recipientId))}
      >
        Remove<span className="visually-hidden"> {name}</span>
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
            <br />
            The recording you saved on your profile. It is only attached; nothing is published.
          </span>
        </span>
      </label>
      <Problem error={error} />
    </>
  );
}

export function ApproveButton({ pitchId, disabled }: { pitchId: number; disabled: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        variant="primary"
        block
        busy={pending}
        disabled={disabled}
        onClick={() => run(() => approvePitchAction(pitchId))}
      >
        Approve this pitch
      </Button>
      <Problem error={error} />
    </>
  );
}
