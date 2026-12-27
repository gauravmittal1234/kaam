'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { deletePrepAction, refreshPrepAction, startPrepAction } from '@/app/actions/prep';
import { ConfirmButton, panelStyles as styles, Problem, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  TextAreaField,
  type ButtonVariant,
} from '@/components/ui';
import { LIMITS, PREPS_PER_DAY, type PrepSummary } from '../types';
import own from './prep.module.css';

const value = (form: FormData, name: string) => String(form.get(name) ?? '');

/** "Prepare" for a role in the candidate's matches, or a link to what is already there. */
export function PrepareForRoleButton({
  roleId,
  roleTitle,
  prepId,
  variant = 'outline',
  size = 'sm',
}: {
  roleId: number;
  roleTitle: string;
  prepId: number | null;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  if (prepId !== null) {
    return (
      <ButtonLink href={`/prep/${prepId}`} variant={variant} size={size}>
        Open interview prep<span className="visually-hidden"> for {roleTitle}</span>
      </ButtonLink>
    );
  }
  return (
    <>
      <Button
        size={size}
        variant={variant}
        busy={pending}
        onClick={() =>
          run(
            () => startPrepAction({ roleId }),
            (result) => router.push(`/prep/${result.prepId}`),
          )
        }
      >
        Prepare for the interview<span className="visually-hidden"> for {roleTitle}</span>
      </Button>
      <Problem error={error} />
    </>
  );
}

const ABOUT_HINT =
  'Which round, who you will meet and their job, how long, and anything they told you to expect.';

/** For one of the candidate's interviews, or for any company typed in. */
export function StartPrepForm({
  interview,
}: {
  interview: { id: number; hasRole: boolean; about: string } | null;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const shared = {
      website: value(form, 'website'),
      jobText: value(form, 'jobText'),
      aboutInterview: value(form, 'aboutInterview'),
    };
    run(
      () =>
        startPrepAction(
          interview
            ? { interviewId: interview.id, ...shared }
            : {
                companyName: value(form, 'companyName'),
                roleTitle: value(form, 'roleTitle'),
                ...shared,
              },
        ),
      (result) => router.push(`/prep/${result.prepId}`),
    );
  };
  return (
    <form className={styles.form} onSubmit={submit} data-testid="prep-form">
      {interview ? null : (
        <div className={styles.pair}>
          <Field label="Company" name="companyName" required maxLength={LIMITS.companyName} />
          <Field label="Job title" name="roleTitle" required maxLength={LIMITS.roleTitle} />
        </div>
      )}
      {interview?.hasRole ? null : (
        <>
          <Field
            label="Company website"
            name="website"
            placeholder="example.com"
            inputMode="url"
            maxLength={LIMITS.website}
            hint="Makes sure we research the right company and not another of the same name."
          />
          <TextAreaField
            label="Job description"
            name="jobText"
            rows={7}
            maxLength={LIMITS.jobText}
            hint="Paste it in full if you have it. The questions get much closer to the real ones."
          />
        </>
      )}
      <TextAreaField
        label="What you know about the interview"
        name="aboutInterview"
        rows={3}
        maxLength={LIMITS.aboutInterview}
        defaultValue={interview?.about ?? ''}
        hint={ABOUT_HINT}
      />
      <p className={styles.small}>
        We look the company up on the web by its name and website only. Your profile (without your
        name), the job description and these notes then go to the AI that writes your questions and
        answers. It takes about three minutes. You can ask for {PREPS_PER_DAY} a day.
      </p>
      <Problem error={error} />
      <Button type="submit" variant="primary" busy={pending}>
        Prepare me
      </Button>
    </form>
  );
}

const POLL_MS = 3000;
const STEPS = [
  { status: 'researching', label: 'Researching the company on the web' },
  { status: 'writing', label: 'Writing your questions, answers and practice' },
] as const;

/** Shown while a pack is being made. Moves on by itself. */
export function PrepProgress({ prepId, status }: { prepId: number; status: string }) {
  const router = useRouter();
  const [now, setNow] = useState(status);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await fetch(`/api/prep/${prepId}/status`, { cache: 'no-store' });
        if (stopped) return;
        if (response.status === 401 || response.status === 404) return router.refresh();
        if (response.ok) {
          const latest = ((await response.json()) as { status: PrepSummary['status'] }).status;
          if (stopped) return;
          if (latest === 'ready' || latest === 'failed') return router.refresh();
          setNow(latest);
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
  }, [prepId, router]);
  const at = STEPS.findIndex((step) => step.status === now);
  return (
    <div className={styles.section} role="status" aria-live="polite" data-testid="prep-progress">
      <ol className={own.progress}>
        {STEPS.map((step, index) => (
          <li key={step.status} data-state={index < at ? 'done' : index === at ? 'now' : 'next'}>
            <span className={own.dot} aria-hidden="true">
              {index < at ? <Icon name="check" size="sm" /> : null}
            </span>
            {step.label}
            {index < at ? <span className="visually-hidden"> (done)</span> : null}
          </li>
        ))}
      </ol>
      <p className={styles.small}>
        This usually takes about three minutes. You can leave this page; it will be under Interview
        prep when it is ready.
      </p>
    </div>
  );
}

export function RetryPrepButton({ prepId }: { prepId: number }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        variant="primary"
        busy={pending}
        onClick={() => run(() => refreshPrepAction(prepId, {}))}
      >
        Try again
      </Button>
      <Problem error={error} />
    </>
  );
}

/** Add what was missing and write it again, or delete it. */
export function PrepUpkeep({
  prepId,
  canAddJob,
  aboutInterview,
  isOpen,
}: {
  prepId: number;
  canAddJob: boolean;
  aboutInterview: string;
  /** Something is missing that only they can add. */
  isOpen?: boolean;
}) {
  const router = useRouter();
  const { pending, error, run } = useRun();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const jobText = value(form, 'jobText');
    run(() =>
      refreshPrepAction(prepId, {
        aboutInterview: value(form, 'aboutInterview'),
        // Left empty, the description already given is kept.
        ...(jobText.trim() ? { jobText } : {}),
      }),
    );
  };
  return (
    <details className={styles.more} open={isOpen || undefined}>
      <summary>Write it again, or delete it</summary>
      <form className={styles.form} onSubmit={submit} data-testid="prep-again">
        {canAddJob ? (
          <TextAreaField
            label="Job description"
            name="jobText"
            rows={5}
            maxLength={LIMITS.jobText}
            hint="Leave this empty to keep the one you gave."
          />
        ) : null}
        <TextAreaField
          label="What you know about the interview"
          name="aboutInterview"
          rows={3}
          defaultValue={aboutInterview}
          maxLength={LIMITS.aboutInterview}
          hint={ABOUT_HINT}
        />
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" size="sm" busy={pending}>
            Write it again
          </Button>
        </div>
      </form>
      <ConfirmButton
        label="Delete this preparation"
        question="Delete this preparation? The questions and answers written for you go for good."
        confirmLabel="Yes, delete it"
        isDestructive
        action={async () => {
          const result = await deletePrepAction(prepId);
          if (result.ok) router.push('/prep');
          return result;
        }}
      />
    </details>
  );
}
