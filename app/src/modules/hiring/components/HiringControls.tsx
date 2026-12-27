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
  requestWorkEmailCodeAction,
  sendHiringMessageAction,
  setRoleOpenAction,
} from '@/app/actions/hiring';
import { ConfirmButton } from '@/components/forms';
import {
  Button,
  Composer,
  Field,
  SelectField,
  TextAreaField,
  type ComposerProps,
} from '@/components/ui';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { MESSAGE_LIMIT, NOTE_LIMIT, STAGE_LABEL } from '../types';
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
      isDestructive
      action={async () => {
        const result = await leaveCompanyAction();
        if (result.ok) router.push('/hiring/verify');
        return result;
      }}
    />
  );
}

// --- roles ---------------------------------------------------------------------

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
          isDestructive
          action={() => moveStageAction(applicationId, 'not_moving_forward')}
        />
      )}
    </div>
  );
}

/** Say no to an applicant from the list. It asks first: they are told, and interviews go. */
export function PassButton({
  applicationId,
  candidateName,
}: {
  applicationId: number;
  candidateName: string;
}) {
  return (
    <ConfirmButton
      label="Pass"
      size="md"
      variant="ghost"
      title={`Pass on ${candidateName}?`}
      question="They are told that you are not moving forward, without a reason. Any interview still to come is cancelled."
      confirmLabel="Yes, close it"
      keepLabel="Keep it open"
      isDestructive
      action={() => moveStageAction(applicationId, 'not_moving_forward')}
    />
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
  view,
}: {
  roles: { roleId: number; title: string; isOpen: boolean; total: number }[];
  roleId: number | null;
  stage: ApplicationStage | null;
  view: 'list' | 'board';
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
        if (stage && view === 'list') query.set('stage', stage);
        if (view === 'board') query.set('view', view);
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
}: {
  label: string;
  hint: string;
  button: string;
  limit: number;
  send: (body: string) => Promise<Result>;
  testId: string;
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
        <Button type="submit" size="sm" busy={pending}>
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

/** A message inside Rolish. It goes at once: there is no draft to approve. */
function MessageComposer({
  send,
  ...rest
}: Pick<ComposerProps, 'label' | 'sendLabel' | 'note' | 'testId' | 'placeholder'> & {
  send: (body: string) => Promise<Result>;
}) {
  const { pending, error, run } = useRun();
  const [body, setBody] = useState('');
  return (
    <Composer
      {...rest}
      value={body}
      onChange={setBody}
      limit={MESSAGE_LIMIT}
      isBusy={pending}
      error={error}
      onSend={() =>
        run(
          () => send(body),
          () => setBody(''),
        )
      }
    />
  );
}

export function HiringMessageForm({ applicationId }: { applicationId: number }) {
  return (
    <MessageComposer
      label="Message the candidate"
      placeholder="Write to the candidate"
      note="Stays on Rolish. No email is sent in your name."
      sendLabel="Send message"
      testId="hiring-message-form"
      send={(body) => sendHiringMessageAction(applicationId, body)}
    />
  );
}

export function CandidateMessageForm({ applicationId }: { applicationId: number }) {
  return (
    <MessageComposer
      label="Reply to the hiring team"
      placeholder="Write to the hiring team"
      note="Stays on Rolish. The hiring team reads it on their side."
      sendLabel="Send reply"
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
