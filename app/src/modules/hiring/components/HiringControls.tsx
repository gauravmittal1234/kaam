'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type FormEvent } from 'react';
import {
  applyThroughRolishAction,
  dismissHiringAnswerAction,
  markApplicationThreadSeenAction,
  sendApplicationMessageAction,
} from '@/app/actions/applications';
import {
  addNoteAction,
  confirmWorkEmailCodeAction,
  leaveCompanyAction,
  markHiringThreadSeenAction,
  moveStageAction,
  postRoleAction,
  requestWorkEmailCodeAction,
  sendHiringMessageAction,
  setRoleOpenAction,
  updateRoleAction,
} from '@/app/actions/hiring';
import { ConfirmButton } from '@/components/forms';
import { Button, ButtonLink, Field, SelectField, TextAreaField } from '@/components/ui';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  PAY_PERIODS_FOR,
  RATE_PERIOD_TEXT,
  type Engagement,
  type PostedPayPeriod,
} from '@/lib/engagement';
import {
  APPLICATION_STAGES,
  type ApplicationStage,
  type ApplyMethod,
  type WorkMode,
} from '../constants';
import {
  DESCRIPTION_LIMIT,
  MAX_SKILLS,
  MESSAGE_LIMIT,
  NOTE_LIMIT,
  STAGE_LABEL,
  WORK_MODE_LABEL,
} from '../types';
import company from './company.module.css';
import styles from './hiring.module.css';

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

// --- work email ---------------------------------------------------------------

/**
 * The work-email check in two steps: ask for a code, then enter it. When nobody has
 * added the company yet, the first step asks for its name and sends the code after.
 */
export function VerifyForm({
  displayName,
  jobTitle,
  pendingEmail,
  email,
}: {
  displayName: string;
  jobTitle: string;
  pendingEmail: string | null;
  /** Filled in when an address already on file is being checked again. */
  email?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(pendingEmail);
  const [needsCompany, setNeedsCompany] = useState<string | null>(null);

  const request = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    setError(null);
    start(async () => {
      const result = await requestWorkEmailCodeAction({
        fullName: text('fullName'),
        jobTitle: text('jobTitle'),
        email: text('email'),
        companyName: needsCompany ? text('companyName') : undefined,
      });
      if (!result.ok) return setError(result.error);
      if (result.status === 'needs_company') return setNeedsCompany(result.domain);
      setNeedsCompany(null);
      setSentTo(result.email);
    });
  };

  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setError(null);
    start(async () => {
      const result = await confirmWorkEmailCodeAction(code);
      if (!result.ok) return setError(result.error);
      // Held for Rolish to look at: this same page says so once it is read again.
      if (result.held) setSentTo(null);
      // A first check leads to what they came for. One who is only checking again goes home.
      else router.push(email ? '/hiring' : '/hiring/roles/new');
      router.refresh();
    });
  };

  if (sentTo) {
    return (
      // Its own key: without one React reuses the code's input as the next form's job title.
      <form
        key="code"
        className={`${styles.form} ${styles.narrow}`}
        onSubmit={confirm}
        data-testid="code-form"
      >
        <p className={`${styles.notice} ${styles.good}`}>
          We sent an 8-digit code to {sentTo}. It works for 10 minutes.
        </p>
        <Field
          label="Code from the email"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          required
        />
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" variant="primary" busy={pending}>
            Check my work email
          </Button>
          <Button variant="ghost" onClick={() => setSentTo(null)} disabled={pending}>
            Use a different address
          </Button>
        </div>
      </form>
    );
  }
  return (
    <form
      key="request"
      className={`${styles.form} ${styles.narrow}`}
      onSubmit={request}
      data-testid="verify-form"
    >
      <Field
        label="Your name"
        name="fullName"
        defaultValue={displayName}
        maxLength={120}
        required
      />
      <Field
        label="Your job title"
        name="jobTitle"
        defaultValue={jobTitle}
        maxLength={120}
        required
      />
      <Field
        label="Work email"
        name="email"
        type="email"
        defaultValue={email}
        autoComplete="email"
        maxLength={320}
        required
        hint="An address at your company’s own domain. Personal addresses such as Gmail or Outlook cannot be used."
      />
      {needsCompany ? (
        <Field
          label="Company name"
          name="companyName"
          maxLength={200}
          required
          hint={`Nobody has added a company for ${needsCompany} yet. Give its name and we will add it. Rolish reviews every company added here; until then it is marked as not reviewed.`}
        />
      ) : null}
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" variant="primary" busy={pending}>
          {needsCompany ? 'Add company and send code' : 'Send code'}
        </Button>
      </div>
    </form>
  );
}

export function LeaveButton({ companyName }: { companyName: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      label="Leave this company"
      question={`Leave ${companyName}? You will stop seeing its roles and applications until you check a work email again.`}
      confirmLabel="Yes, leave"
      keepLabel="Stay"
      action={async () => {
        const result = await leaveCompanyAction();
        if (result.ok) router.push('/hiring/verify');
        return result;
      }}
    />
  );
}

// --- roles ---------------------------------------------------------------------

export interface RoleFormValues {
  title: string;
  workMode: WorkMode;
  location: string;
  description: string;
  skills: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  engagement: Engagement;
  contractMonths: number | null;
  payPeriod: PostedPayPeriod;
  payMinInr: number | null;
  payMaxInr: number | null;
  applyMethod: ApplyMethod;
  applyLink: string | null;
}

const PER: Record<PostedPayPeriod, string> = { year: 'a year', ...RATE_PERIOD_TEXT };
const PAY_PERIOD_CHOICE: Record<PostedPayPeriod, string> = {
  year: 'A year',
  month: 'A month',
  day: 'A day',
  project: 'The whole project',
};

const numberOrNull = (value: FormDataEntryValue | null): number | null => {
  const text = String(value ?? '').trim();
  if (text === '') return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

/** Post a role, or edit one. `roleId` set means edit. */
export function RoleForm({ roleId, initial }: { roleId?: number; initial?: RoleFormValues }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<ApplyMethod>(initial?.applyMethod ?? 'kaam');
  const [engagement, setEngagement] = useState<Engagement>(initial?.engagement ?? 'full_time');
  const [payPeriod, setPayPeriod] = useState<PostedPayPeriod>(initial?.payPeriod ?? 'year');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    const input = {
      title: text('title'),
      workMode: text('workMode'),
      location: text('location'),
      description: text('description'),
      skills: text('skills')
        .split(/[,\n]/)
        .map((skill) => skill.trim())
        .filter(Boolean),
      experienceMinYears: numberOrNull(form.get('experienceMinYears')),
      experienceMaxYears: numberOrNull(form.get('experienceMaxYears')),
      engagement,
      contractMonths: engagement === 'contract' ? numberOrNull(form.get('contractMonths')) : null,
      payPeriod,
      payMinInr: numberOrNull(form.get('payMinInr')),
      payMaxInr: numberOrNull(form.get('payMaxInr')),
      applyMethod: method,
      applyLink: method === 'link' ? text('applyLink') : null,
    };
    setError(null);
    start(async () => {
      if (roleId) {
        const result = await updateRoleAction(roleId, input);
        if (!result.ok) return setError(result.error);
        router.push(`/hiring/roles/${roleId}`);
      } else {
        const result = await postRoleAction(input);
        if (!result.ok) return setError(result.error);
        router.push(`/hiring/roles/${result.roleId}`);
      }
      router.refresh();
    });
  };

  return (
    <form className={company.roleForm} onSubmit={submit} data-testid="role-form">
      <section aria-labelledby="role-what">
        <h2 id="role-what">The role</h2>
        <Field
          label="Role title"
          name="title"
          defaultValue={initial?.title}
          maxLength={200}
          required
        />
        <div className={styles.pair}>
          <SelectField
            label="Kind of work"
            name="engagement"
            value={engagement}
            onChange={(event) => {
              const next = event.target.value as Engagement;
              setEngagement(next);
              // A salary is not a day rate: each kind of work has its own ways to quote pay.
              setPayPeriod(PAY_PERIODS_FOR[next][0] as PostedPayPeriod);
            }}
          >
            {ENGAGEMENTS.map((kind) => (
              <option key={kind} value={kind}>
                {ENGAGEMENT_LABEL[kind]}
              </option>
            ))}
          </SelectField>
          {engagement === 'contract' ? (
            <Field
              label="Length of the contract (months)"
              name="contractMonths"
              type="number"
              min={1}
              max={MAX_CONTRACT_MONTHS}
              step={1}
              defaultValue={initial?.contractMonths ?? ''}
              required
            />
          ) : null}
        </div>
        <div className={styles.pair}>
          <SelectField
            label="Where the work happens"
            name="workMode"
            defaultValue={initial?.workMode ?? 'onsite'}
          >
            {(Object.keys(WORK_MODE_LABEL) as WorkMode[]).map((mode) => (
              <option key={mode} value={mode}>
                {WORK_MODE_LABEL[mode]}
              </option>
            ))}
          </SelectField>
          <Field
            label="Location"
            name="location"
            defaultValue={initial?.location}
            maxLength={200}
            required
            hint="A city, or “India” for a role that is remote within India."
          />
        </div>
      </section>
      <section aria-labelledby="role-who">
        <h2 id="role-who">What they will do, and who fits</h2>
        <TextAreaField
          label="Description"
          name="description"
          defaultValue={initial?.description}
          rows={10}
          maxLength={DESCRIPTION_LIMIT}
          required
          hint="Plain text. Candidates see it exactly as typed."
        />
        <Field
          label="Skills"
          name="skills"
          defaultValue={initial?.skills.join(', ')}
          maxLength={1500}
          hint={`Separate with commas. Up to ${MAX_SKILLS}.`}
        />
        <div className={styles.pair}>
          <Field
            label="Experience from (years)"
            name="experienceMinYears"
            type="number"
            min={0}
            max={50}
            step={1}
            defaultValue={initial?.experienceMinYears ?? ''}
          />
          <Field
            label="Experience to (years)"
            name="experienceMaxYears"
            type="number"
            min={0}
            max={50}
            step={1}
            defaultValue={initial?.experienceMaxYears ?? ''}
          />
        </div>
      </section>
      <section aria-labelledby="role-pay">
        <h2 id="role-pay">Pay</h2>
        <p>Candidates see it with the role. Leave both empty to publish no pay.</p>
        <SelectField
          label="Pay is for"
          name="payPeriod"
          value={payPeriod}
          onChange={(event) => setPayPeriod(event.target.value as PostedPayPeriod)}
        >
          {PAY_PERIODS_FOR[engagement].map((period) => (
            <option key={period} value={period}>
              {PAY_PERIOD_CHOICE[period]}
            </option>
          ))}
        </SelectField>
        <div className={styles.pair}>
          <Field
            label={`Published pay from (₹ ${PER[payPeriod]}, optional)`}
            name="payMinInr"
            type="number"
            min={1}
            step={1}
            defaultValue={initial?.payMinInr ?? ''}
          />
          <Field
            label={`Published pay to (₹ ${PER[payPeriod]}, optional)`}
            name="payMaxInr"
            type="number"
            min={1}
            step={1}
            defaultValue={initial?.payMaxInr ?? ''}
          />
        </div>
      </section>
      <section aria-labelledby="role-apply">
        <h2 id="role-apply">Applying</h2>
        <SelectField
          label="How candidates apply"
          name="applyMethod"
          value={method}
          onChange={(event) => setMethod(event.target.value as ApplyMethod)}
        >
          <option value="kaam">Apply through Rolish</option>
          <option value="link">Our own apply link</option>
        </SelectField>
        {method === 'link' ? (
          <Field
            label="Apply link"
            name="applyLink"
            type="url"
            defaultValue={initial?.applyLink ?? ''}
            maxLength={1000}
            required
            hint="Must start with https://"
          />
        ) : null}
      </section>
      <footer>
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" variant="primary" busy={pending}>
            {roleId ? 'Save changes' : 'Post role'}
          </Button>
          <ButtonLink href={roleId ? `/hiring/roles/${roleId}` : '/hiring/roles'} variant="ghost">
            Cancel
          </ButtonLink>
        </div>
      </footer>
    </form>
  );
}

export function RoleOpenButton({ roleId, isOpen }: { roleId: number; isOpen: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        busy={pending}
        onClick={() => run(() => setRoleOpenAction(roleId, !isOpen))}
      >
        {isOpen ? 'Close role' : 'Reopen role'}
      </Button>
      <Problem error={error} />
    </>
  );
}

// --- applications ----------------------------------------------------------------

const PATH: ApplicationStage[] = APPLICATION_STAGES.filter(
  (stage) => stage !== 'not_moving_forward',
);

/** Every stage, to move to any of them. Closing an application is last and asks first. */
export function StageMover({
  applicationId,
  current,
}: {
  applicationId: number;
  current: ApplicationStage;
}) {
  const { pending, error, run } = useRun();
  const at = PATH.indexOf(current);
  return (
    <div className={company.stages} data-testid="stage-mover">
      <p id="stage-help">Move to another stage. The candidate is told, in neutral words.</p>
      <ol aria-describedby="stage-help">
        {PATH.map((stage, index) => (
          <li key={stage} data-done={index < at || undefined}>
            <button
              type="button"
              aria-pressed={stage === current}
              disabled={pending || stage === current}
              onClick={() => run(() => moveStageAction(applicationId, stage))}
            >
              {STAGE_LABEL[stage]}
            </button>
          </li>
        ))}
      </ol>
      <Problem error={error} />
      {current === 'not_moving_forward' ? null : (
        <ConfirmButton
          label={STAGE_LABEL.not_moving_forward}
          variant="ghost"
          question="Close this application? The candidate is told that you are not moving forward, without a reason, and any interview still to come is cancelled."
          confirmLabel="Yes, close it"
          keepLabel="Keep it open"
          action={() => moveStageAction(applicationId, 'not_moving_forward')}
        />
      )}
    </div>
  );
}

/** The main button of an application, when the next thing is a stage. */
export function MoveButton({
  applicationId,
  to,
  label,
}: {
  applicationId: number;
  to: ApplicationStage;
  label: string;
}) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        variant="primary"
        block
        busy={pending}
        onClick={() => run(() => moveStageAction(applicationId, to))}
      >
        {label}
      </Button>
      <Problem error={error} />
    </>
  );
}

/** Which role's applicants to show. Choosing one goes there at once. */
export function RoleFilter({
  roles,
  roleId,
  stage,
}: {
  roles: { roleId: number; title: string; isOpen: boolean; total: number }[];
  roleId: number | null;
  stage: ApplicationStage | null;
}) {
  const router = useRouter();
  const isListed = roleId === null || roles.some((role) => role.roleId === roleId);
  return (
    <SelectField
      label="Role"
      name="role"
      hideLabel
      className={company.roleFilter}
      value={roleId ?? ''}
      onChange={(event) => {
        const query = new URLSearchParams();
        if (event.target.value) query.set('role', event.target.value);
        if (stage) query.set('stage', stage);
        router.push(query.size > 0 ? `/hiring/applicants?${query}` : '/hiring/applicants');
      }}
    >
      <option value="">All roles</option>
      {isListed ? null : <option value={roleId ?? ''}>This role</option>}
      {roles.map((role) => (
        <option key={role.roleId} value={role.roleId}>
          {role.title} ({role.total}){role.isOpen ? '' : ', closed'}
        </option>
      ))}
    </SelectField>
  );
}

function TextForm({
  label,
  hint,
  button,
  limit,
  send,
  testId,
  isMain = false,
}: {
  label: string;
  hint: string;
  button: string;
  limit: number;
  send: (body: string) => Promise<Result>;
  testId: string;
  /** This is what the screen is for, so its button is the solid one. */
  isMain?: boolean;
}) {
  const { pending, error, run } = useRun();
  const [body, setBody] = useState('');
  return (
    <form
      className={styles.stack}
      data-testid={testId}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => send(body),
          () => setBody(''),
        );
      }}
    >
      <TextAreaField
        label={label}
        name="body"
        rows={3}
        maxLength={limit}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        hint={hint}
        required
      />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" variant={isMain ? 'primary' : 'outline'} size="sm" busy={pending}>
          {button}
        </Button>
      </div>
    </form>
  );
}

export function NoteForm({ applicationId }: { applicationId: number }) {
  return (
    <TextForm
      label="Add a private note"
      hint="Only your company’s verified hiring team can read notes. The candidate never sees them."
      button="Save note"
      limit={NOTE_LIMIT}
      testId="note-form"
      send={(body) => addNoteAction(applicationId, body)}
    />
  );
}

export function HiringMessageForm({
  applicationId,
  isMain,
}: {
  applicationId: number;
  isMain?: boolean;
}) {
  return (
    <TextForm
      isMain={isMain}
      label="Message the candidate"
      hint="Stays inside Rolish. The candidate reads it in their Messages; no email is sent in your name."
      button="Send message"
      limit={MESSAGE_LIMIT}
      testId="hiring-message-form"
      send={(body) => sendHiringMessageAction(applicationId, body)}
    />
  );
}

export function CandidateMessageForm({ applicationId }: { applicationId: number }) {
  return (
    <TextForm
      label="Reply to the hiring team"
      hint="Stays inside Rolish. The hiring team reads it on their side."
      button="Send reply"
      limit={MESSAGE_LIMIT}
      isMain
      testId="candidate-message-form"
      send={(body) => sendApplicationMessageAction(applicationId, body)}
    />
  );
}

export function NoAnswerNeeded({ applicationId }: { applicationId: number }) {
  const { pending, error, run } = useRun();
  return (
    <div>
      <Button
        variant="ghost"
        size="sm"
        busy={pending}
        data-testid="dismiss-hiring-answer"
        onClick={() => run(() => dismissHiringAnswerAction(applicationId))}
      >
        No answer needed
      </Button>
      <Problem error={error} />
    </div>
  );
}

/** Tell the server the reader has opened this thread, once. */
export function ThreadSeenMarker({
  applicationId,
  side,
}: {
  applicationId: number;
  side: 'hiring' | 'candidate';
}) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const mark = side === 'hiring' ? markHiringThreadSeenAction : markApplicationThreadSeenAction;
    void mark(applicationId).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [applicationId, side, router]);
  return null;
}

/** The candidate approves exactly what they were shown, named by its fingerprint. */
export function ApplyButton({ pitchId, fingerprint }: { pitchId: number; fingerprint: string }) {
  const { pending, error, run } = useRun();
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        <Button
          variant="primary"
          busy={pending}
          data-testid="apply-through-rolish"
          onClick={() => run(() => applyThroughRolishAction(pitchId, fingerprint))}
        >
          Approve and apply through Rolish
        </Button>
      </div>
      <Problem error={error} />
    </div>
  );
}
