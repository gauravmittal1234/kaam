'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import {
  applyThroughRolishAction,
  dismissHiringAnswerAction,
  markApplicationThreadSeenAction,
  markStageSeenAction,
  sendApplicationMessageAction,
} from '@/app/actions/applications';
import {
  addNoteAction,
  markHiringThreadSeenAction,
  moveStageAction,
  sendHiringMessageAction,
  setRoleOpenAction,
} from '@/app/actions/hiring';
import { ConfirmButton, reach } from '@/components/forms';
import {
  Button,
  Composer,
  Dialog,
  SelectField,
  TextAreaField,
  useToast,
  type ComposerProps,
} from '@/components/ui';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { CLOSED_STAGES, MESSAGE_LIMIT, NOTE_LIMIT, STAGE_LABEL, STAGE_NOTICE } from '../types';
import company from './company.module.css';
import controls from './controls.module.css';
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

/** What the candidate is told, before it is told. Back to "New" is the one quiet move. */
function told(stage: ApplicationStage): string {
  return stage === 'new'
    ? 'They are not told about this one.'
    : `They are told at once: “${STAGE_NOTICE[stage]}”`;
}

/** Where an application goes from each stage. Any other move is one press further. */
const USUAL_NEXT: Record<ApplicationStage, ApplicationStage[]> = {
  new: ['shortlisted', 'interview', 'not_moving_forward'],
  shortlisted: ['interview', 'offer', 'not_moving_forward'],
  interview: ['offer', 'shortlisted', 'not_moving_forward'],
  offer: ['hired', 'interview', 'not_moving_forward'],
  hired: ['offer', 'not_moving_forward'],
  not_moving_forward: ['shortlisted', 'interview'],
};

/** Choose a stage, read what the candidate is told, then move them. */
export function StageMover({
  applicationId,
  candidateName,
  current,
}: {
  applicationId: number;
  candidateName: string;
  current: ApplicationStage;
}) {
  const { pending, error, run, setError } = useRun();
  const [isOpen, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ApplicationStage | null>(null);
  const [isAll, setAll] = useState(false);
  const usual = USUAL_NEXT[current];
  const close = () => {
    setOpen(false);
    setAll(false);
    setChosen(null);
    setError(null);
  };
  const isEnd = chosen === 'not_moving_forward';
  const endsInterviews = chosen !== null && CLOSED_STAGES.includes(chosen);
  return (
    <>
      <Button
        size="sm"
        aria-haspopup="dialog"
        data-tip="applicant-stage"
        onClick={() => setOpen(true)}
      >
        Change stage
      </Button>
      <Dialog
        title={`Where is ${candidateName} now?`}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button
              variant={isEnd ? 'danger' : 'primary'}
              busy={pending}
              disabled={chosen === null}
              onClick={() => {
                if (chosen) run(() => moveStageAction(applicationId, chosen), close);
              }}
            >
              {isEnd ? 'Yes, close it' : chosen ? `Move to ${STAGE_LABEL[chosen]}` : 'Move'}
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Keep it as it is
            </Button>
          </>
        }
      >
        <div className={controls.mover} data-testid="stage-mover">
          <div role="group" aria-label="Stage" className={controls.choices}>
            {APPLICATION_STAGES.filter(
              (stage) => isAll || stage === current || usual.includes(stage),
            ).map((stage) => (
              <button
                key={stage}
                type="button"
                data-stage={stage}
                aria-pressed={stage === (chosen ?? current)}
                disabled={pending || stage === current}
                onClick={() => setChosen(stage)}
              >
                {STAGE_LABEL[stage]}
                {stage === current ? <small>Now</small> : null}
              </button>
            ))}
          </div>
          {isAll ? null : (
            <button type="button" className={controls.other} onClick={() => setAll(true)}>
              Another stage
            </button>
          )}
          <p aria-live="polite" className={controls.told}>
            {chosen ? told(chosen) : 'You see what they are told before anything happens.'}
            {isEnd ? ' No reason is given.' : null}
            {endsInterviews ? ' Any interview still to come is cancelled.' : null}
          </p>
          <Problem error={error} />
        </div>
      </Dialog>
    </>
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
  done,
}: {
  applicationId: number;
  to: ApplicationStage;
  label: string;
  /** Said once it worked, where the applicant then leaves the screen. */
  done?: string;
}) {
  const { pending, error, run } = useRun();
  const toast = useToast();
  return (
    <>
      <Button
        variant="primary"
        block
        busy={pending}
        onClick={() =>
          run(
            () => moveStageAction(applicationId, to),
            () => {
              if (done) toast(done);
            },
          )
        }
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

/** The same places as the stage tabs, as one choice for a phone. */
export function StageFilter({
  value,
  options,
}: {
  value: string;
  options: { href: string; label: string }[];
}) {
  const router = useRouter();
  return (
    <SelectField
      label="Stage"
      name="stage"
      hideLabel
      className={company.stageFilter}
      value={value}
      onChange={(event) => router.push(event.target.value)}
    >
      {options.map(({ href, label }) => (
        <option key={href} value={href}>
          {label}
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
    // Left unread when it cannot be reached: the next look marks it.
    void reach(() => mark(applicationId)).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [applicationId, side, router]);
  return null;
}

/** Tell the server the candidate has been shown this stage, once: the badge for it clears. */
export function StageSeenMarker({
  applicationId,
  eventId,
}: {
  applicationId: number;
  eventId: number;
}) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    // Still news when it cannot be reached: the next look marks it.
    void reach(() => markStageSeenAction(applicationId, eventId)).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [applicationId, eventId, router]);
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
