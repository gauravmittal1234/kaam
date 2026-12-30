'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  deletePrepAction,
  prepBriefAction,
  refreshPrepAction,
  startPrepAction,
} from '@/app/actions/prep';
import { ConfirmButton, panelStyles as styles, Problem, useRun } from '@/components/forms';
import { CopyBrief } from '@/components/forms/CopyBrief';
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  TextAreaField,
  type ButtonVariant,
} from '@/components/ui';
import { LIMITS, PREPS_PER_DAY, type PrepSummary } from '../types';
import phone from '@/components/ui/phone.module.css';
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
        aria-label={`Prepare for the interview for ${roleTitle}`}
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
        <span className={phone.wide}>Prepare for the interview</span>
        <span className={phone.phone}>Prepare</span>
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
  canWrite = true,
}: {
  interview: { id: number; hasRole: boolean; about: string } | null;
  /** Rolish can prepare it now. Their own AI always can. */
  canWrite?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const { pending, error, run } = useRun();
  const answers = () => {
    const typed = new FormData(form.current!);
    const shared = {
      website: value(typed, 'website'),
      jobText: value(typed, 'jobText'),
      aboutInterview: value(typed, 'aboutInterview'),
    };
    return interview
      ? { interviewId: interview.id, ...shared }
      : {
          companyName: value(typed, 'companyName'),
          roleTitle: value(typed, 'roleTitle'),
          ...shared,
        };
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canWrite) return;
    run(
      () => startPrepAction(answers()),
      (result) => router.push(`/prep/${result.prepId}`),
    );
  };
  const hasJob = interview?.hasRole ?? false;
  const about = (
    <TextAreaField
      label="What you know about the interview"
      name="aboutInterview"
      rows={3}
      maxLength={LIMITS.aboutInterview}
      defaultValue={interview?.about ?? ''}
      hint={ABOUT_HINT}
    />
  );
  return (
    <form ref={form} className={own.startForm} onSubmit={submit} data-testid="prep-form">
      {interview ? null : (
        <div className={own.which}>
          <Field label="Company" name="companyName" required maxLength={LIMITS.companyName} />
          <Field label="Job title" name="roleTitle" required maxLength={LIMITS.roleTitle} />
        </div>
      )}
      {hasJob ? (
        about
      ) : (
        <>
          <TextAreaField
            label="Job description"
            name="jobText"
            className={own.jobText}
            rows={8}
            maxLength={LIMITS.jobText}
            placeholder="Paste it here. The questions get much closer to the real ones."
          />
          <details className={own.more}>
            <summary>
              <Icon name="plus" size="sm" />
              Add more, if you have it
            </summary>
            <div>
              <Field
                label="Company website"
                name="website"
                placeholder="example.com"
                inputMode="url"
                maxLength={LIMITS.website}
                hint="Makes sure we research the right company and not another of the same name."
              />
              {about}
            </div>
          </details>
        </>
      )}
      <Problem error={error} />
      {canWrite ? (
        <div className={own.go}>
          <Button type="submit" variant="primary" busy={pending}>
            Prepare me
          </Button>
          <span>Takes about three minutes</span>
        </div>
      ) : null}
      <p className={styles.small} hidden={!canWrite}>
        We look the company up on the web by its name and website only. Your profile (without your
        name), the job description and these notes then go to the AI that writes your questions and
        answers. You can ask for {PREPS_PER_DAY} a day.
      </p>
      <div className={own.ownAi}>
        <h3>{canWrite ? 'Or use your own AI' : 'Use your own AI'}</h3>
        <p>
          Copy a brief into Claude, ChatGPT, Gemini or another chat, and practise there. It holds
          your profile without your name, and what is above. The company behind that AI sees it.
        </p>
        <CopyBrief
          variant="outline"
          testId="copy-prep-brief"
          load={() => prepBriefAction(answers())}
          next="Copied. Paste it into a new chat. The answer stays there: Rolish does not see or check it."
        />
      </div>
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

/** Nothing came of it. One thing to do about that, and a quiet way to be rid of it. */
export function UnfinishedPrep({
  prepId,
  failure,
  canAddJob,
  needsJob,
  aboutInterview,
  hasOld,
}: {
  prepId: number;
  failure: string | null;
  canAddJob: boolean;
  /** The job was never described: most likely why it failed. */
  needsJob: boolean;
  aboutInterview: string;
  /** An earlier pack is still there to read. */
  hasOld: boolean;
}) {
  const { pending, error, run } = useRun();
  const fields = <AgainFields canAddJob={canAddJob && !needsJob} aboutInterview={aboutInterview} />;
  return (
    <section className={own.unfinished}>
      <div>
        <h2>{needsJob ? 'Add the job description' : 'This did not finish'}</h2>
        <p role="alert" data-testid="prep-failure">
          {failure ?? 'Preparing this did not work.'}
        </p>
        {hasOld ? <p>What you had before is still below.</p> : null}
      </div>
      <form
        className={own.startForm}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          run(() => refreshPrepAction(prepId, againFrom(form)));
        }}
        data-testid="prep-unfinished"
      >
        {needsJob ? (
          <TextAreaField
            label="Job description"
            name="jobText"
            className={own.jobText}
            rows={6}
            maxLength={LIMITS.jobText}
            placeholder="Paste it here"
          />
        ) : null}
        <details className={own.more}>
          <summary>
            <Icon name="plus" size="sm" />
            {needsJob ? 'Say what you know about the interview' : 'Change what you told us'}
          </summary>
          <div>{fields}</div>
        </details>
        <Problem error={error} />
        <div className={own.go}>
          <Button type="submit" variant="primary" busy={pending}>
            {needsJob ? 'Prepare me' : 'Try again'}
          </Button>
          <DeletePrep prepId={prepId} />
        </div>
      </form>
    </section>
  );
}

const againFrom = (form: FormData) => {
  const jobText = value(form, 'jobText');
  return {
    aboutInterview: value(form, 'aboutInterview'),
    // Left empty, the description already given is kept.
    ...(jobText.trim() ? { jobText } : {}),
  };
};

function AgainFields({
  canAddJob,
  aboutInterview,
}: {
  canAddJob: boolean;
  aboutInterview: string;
}) {
  return (
    <>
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
    </>
  );
}

function DeletePrep({ prepId }: { prepId: number }) {
  const router = useRouter();
  return (
    <ConfirmButton
      size="md"
      variant="ghost"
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
  );
}

/** Write it again with something more to go on, or delete it. */
export function PrepUpkeep({
  prepId,
  canAddJob,
  aboutInterview,
}: {
  prepId: number;
  canAddJob: boolean;
  aboutInterview: string;
}) {
  const { pending, error, run } = useRun();
  return (
    <details className={styles.more}>
      <summary>Write it again, or delete it</summary>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          run(() => refreshPrepAction(prepId, againFrom(form)));
        }}
        data-testid="prep-again"
      >
        <AgainFields canAddJob={canAddJob} aboutInterview={aboutInterview} />
        <Problem error={error} />
        <div className={own.go}>
          <Button type="submit" busy={pending}>
            Write it again
          </Button>
          <DeletePrep prepId={prepId} />
        </div>
      </form>
    </details>
  );
}
