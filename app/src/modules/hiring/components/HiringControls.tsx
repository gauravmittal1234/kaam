'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import {
  dismissHiringAnswerAction,
  markApplicationThreadSeenAction,
  markStageSeenAction,
  sendApplicationMessageAction,
} from '@/app/actions/applications';
import {
  addNoteAction,
  changeNoteAction,
  markHiringThreadSeenAction,
  moveStageAction,
  sendHiringMessageAction,
  setRoleOpenAction,
  undoStageMoveAction,
} from '@/app/actions/hiring';
import { ConfirmButton, reach } from '@/components/forms';
import { useKeptText } from '@/components/forms/unsaved';
import { BackAgain } from '@/components/forms/UnsavedNote';
import {
  Button,
  Composer,
  Dialog,
  Icon,
  Popover,
  SelectField,
  TextAreaField,
  useIsPhone,
  useToast,
  type ComposerProps,
} from '@/components/ui';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import {
  CLOSED_STAGES,
  DECLINE_NOTE_LIMIT,
  DECLINE_STARTS,
  MESSAGE_LIMIT,
  NOTE_LIMIT,
  STAGE_LABEL,
  STAGE_NOTICE,
  told,
  UNDO_SECONDS,
} from '../types';
import { applicantsHref, type ApplicantsPlace } from './applicants-place';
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

/** Closing asks first and says what becomes of the people in it. Either can be taken back. */
export function RoleOpenButton({
  roleId,
  isOpen,
  title,
  inProgress = 0,
}: {
  roleId: number;
  isOpen: boolean;
  title: string;
  /** Applicants who are neither hired nor turned down. */
  inProgress?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const { pending, error, run } = useRun();
  const reopen = () =>
    void reach(() => setRoleOpenAction(roleId, true)).then((result) => {
      toast(result.ok ? 'Open again.' : result.error);
      router.refresh();
    });
  if (isOpen) {
    const people = inProgress === 1 ? '1 applicant' : `${inProgress} applicants`;
    return (
      <ConfirmButton
        label="Close role"
        size="md"
        title={`Close “${title}”?`}
        question={
          <>
            <p>Candidates stop seeing it in their jobs, and nobody new can apply.</p>
            {inProgress > 0 ? (
              <p>
                {people} still in progress {inProgress === 1 ? 'stays' : 'stay'} here. You can go on
                writing, interviewing and making offers. Rolish does not tell them that the role is
                closed.
              </p>
            ) : null}
            <p>You can reopen it whenever you like.</p>
          </>
        }
        confirmLabel="Close role"
        keepLabel="Keep it open"
        action={async () => {
          const result = await setRoleOpenAction(roleId, false);
          if (result.ok) {
            toast('Role closed.', { duration: 8000, action: { label: 'Undo', onPress: reopen } });
          }
          return result;
        }}
      />
    );
  }
  return (
    <>
      <Button
        busy={pending}
        onClick={() =>
          run(
            () => setRoleOpenAction(roleId, true),
            () => toast('Open again. Candidates can find it.'),
          )
        }
      >
        Reopen role
      </Button>
      <Problem error={error} />
    </>
  );
}

// --- applications ----------------------------------------------------------------

/** What was done, for the note that offers to take it back. */
const DONE: Record<ApplicationStage, string> = {
  new: 'Moved back to New.',
  shortlisted: 'Shortlisted.',
  interview: 'Moved to Interview.',
  offer: 'Moved to Offer.',
  hired: 'Marked as hired.',
  not_moving_forward: 'Declined.',
};

/** Moves an application, says so, and offers to take it back while the candidate is not told. */
function useMove(applicationId: number) {
  const router = useRouter();
  const toast = useToast();
  return async (to: ApplicationStage, note?: string): Promise<Result> => {
    const result = await moveStageAction(applicationId, to, note);
    if (!result.ok) return result;
    const { from, isUndoable } = result.move;
    if (from === to) return result;
    if (!isUndoable) {
      toast(`${DONE[to]} They have been told.`);
      return result;
    }
    toast(`${DONE[to]}${to === 'new' ? '' : ' They are told in a few seconds.'}`, {
      // A little less than the server waits, so that the press still counts.
      duration: (UNDO_SECONDS - 2) * 1000,
      action: {
        label: 'Undo',
        onPress: () =>
          void reach(() => undoStageMoveAction(applicationId, from, to)).then((undone) => {
            toast(
              undone.ok
                ? `Undone. Back to ${STAGE_LABEL[from]}${to === 'new' ? '' : ', and they were not told'}.`
                : undone.error,
            );
            router.refresh();
          }),
      },
    });
    return result;
  };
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
  isIcon,
}: {
  applicationId: number;
  candidateName: string;
  current: ApplicationStage;
  /** On a card of the board: a small button with only a sign on it. */
  isIcon?: boolean;
}) {
  const { pending, error, run, setError } = useRun();
  const move = useMove(applicationId);
  const [isOpen, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ApplicationStage | null>(null);
  const [isAll, setAll] = useState(false);
  const [line, setLine] = useState('');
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
      {isIcon ? (
        <button
          type="button"
          className={controls.moveIcon}
          aria-haspopup="dialog"
          aria-label={`Move ${candidateName} to another stage`}
          onClick={() => setOpen(true)}
        >
          Move
          <Icon name="next" size="sm" />
        </button>
      ) : (
        <Button
          size="sm"
          aria-haspopup="dialog"
          data-tip="applicant-stage"
          onClick={() => setOpen(true)}
        >
          Change stage
        </Button>
      )}
      <Dialog
        title={`Move ${candidateName} to another stage`}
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
                if (chosen) run(() => move(chosen, isEnd ? line : undefined), close);
              }}
            >
              {isEnd ? 'Decline' : chosen ? `Move to ${STAGE_LABEL[chosen]}` : 'Move'}
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Cancel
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
          {isEnd ? <DeclineLine line={line} setLine={setLine} isBusy={pending} /> : null}
          {isEnd ? null : (
            <p aria-live="polite" className={controls.told}>
              {chosen ? told(chosen) : 'Choose a stage to see what they will read.'}
              {endsInterviews ? ' Any interview still to come is cancelled.' : null}
            </p>
          )}
          <Problem error={error} />
        </div>
      </Dialog>
    </>
  );
}

/** Copies an address, and says so. */
export function CopyLink({ url }: { url: string }) {
  const toast = useToast();
  return (
    <Button
      onClick={() =>
        void navigator.clipboard.writeText(url).then(
          () => toast('Link copied'),
          () => toast(`Copy it from here: ${url}`),
        )
      }
    >
      <Icon name="copy" size="sm" />
      Copy link
    </Button>
  );
}

/** Say no to an applicant. It asks first: they are told, and interviews go. */
export function PassButton({
  applicationId,
  candidateName,
}: {
  applicationId: number;
  candidateName: string;
}) {
  const move = useMove(applicationId);
  const [line, setLine] = useState('');
  return (
    <ConfirmButton
      label="Decline"
      size="md"
      variant="ghost"
      title={`Decline ${candidateName}?`}
      question={<DeclineLine line={line} setLine={setLine} />}
      confirmLabel="Decline"
      keepLabel="Cancel"
      isDestructive
      isSheet
      action={() => move('not_moving_forward', line)}
    />
  );
}

const LINE_RULES =
  'Keep it kind and about the role. Nothing about age, gender, family, health, religion or where they are from.';

/** The team's own line with a decline, and everything the candidate will read, as they will. */
function DeclineLine({
  line,
  setLine,
  isBusy,
}: {
  line: string;
  setLine: (line: string) => void;
  isBusy?: boolean;
}) {
  const isPhone = useIsPhone();
  const typed = line.replace(/\s+/g, ' ').trim();
  const own = (
    <div key="own" className={controls.own}>
      <TextAreaField
        label={isPhone ? 'Add your own (optional)' : 'Add a line of your own (optional)'}
        name="line"
        rows={2}
        maxLength={DECLINE_NOTE_LIMIT}
        value={line}
        disabled={isBusy}
        onChange={(event) => setLine(event.target.value)}
        hint={isPhone ? undefined : LINE_RULES}
      />
      {isPhone ? (
        <span className={controls.rules}>
          <Popover isIconOnly isAtEnd label="What to write">
            {LINE_RULES}
          </Popover>
        </span>
      ) : null}
    </div>
  );
  const starts = (
    <div key="starts" role="group" aria-label="Start with" className={controls.starts}>
      {DECLINE_STARTS.map((start) => (
        <button
          key={start}
          type="button"
          disabled={
            isBusy || line.includes(start) || typed.length + start.length + 1 > DECLINE_NOTE_LIMIT
          }
          onClick={() => setLine(typed ? `${typed} ${start}` : start)}
        >
          <Icon name="plus" size="sm" />
          {start}
        </button>
      ))}
    </div>
  );
  const reads = (
    <figure key="reads" className={controls.reads}>
      <figcaption>They will read</figcaption>
      <p data-testid="decline-preview">
        {STAGE_NOTICE.not_moving_forward}
        {typed ? <q>{typed}</q> : null}
      </p>
    </figure>
  );
  const after = (
    <p key="after" className={controls.after}>
      Any interview still to come is cancelled.
    </p>
  );
  return (
    <div className={controls.decline} data-testid="decline-line">
      {/* On a phone what they will read comes first: the keyboard would cover it further down. */}
      {isPhone ? [reads, starts, own, after] : [own, starts, reads, after]}
    </div>
  );
}

/** The main button of an application, when the next thing is a stage. What it says is beside it. */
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
  const move = useMove(applicationId);
  // The end of the way, for both: read what they are told before they are told it.
  if (to === 'hired') {
    return (
      <ConfirmButton
        label={label}
        variant="primary"
        size="md"
        title="Mark them as hired?"
        question={`${told(to)} Any interview still to come is cancelled.`}
        confirmLabel="Mark as hired"
        action={() => move(to)}
      />
    );
  }
  return (
    <>
      <Button variant="primary" block busy={pending} onClick={() => run(() => move(to))}>
        {label}
      </Button>
      <Problem error={error} />
    </>
  );
}

/** Which role's applicants to show. Choosing one goes there at once. */
export function RoleFilter({
  roles,
  place,
}: {
  roles: { roleId: number; title: string; isOpen: boolean; total: number }[];
  place: ApplicantsPlace;
}) {
  const router = useRouter();
  const { roleId } = place;
  const isListed = roleId === null || roles.some((role) => role.roleId === roleId);
  return (
    <SelectField
      label="Role"
      name="role"
      hideLabel
      className={company.roleFilter}
      value={roleId ?? ''}
      onChange={(event) =>
        router.push(
          applicantsHref({
            ...place,
            roleId: event.target.value ? Number(event.target.value) : null,
            // An answer belongs to the questions of one role.
            narrowing: { ...place.narrowing, answer: null },
          }),
        )
      }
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
  start = '',
  onEnd,
}: {
  label: string;
  hint?: string;
  button: string;
  limit: number;
  send: (body: string) => Promise<Result>;
  testId: string;
  /** The words to change. */
  start?: string;
  /** Saved, or left as it was. */
  onEnd?: () => void;
}) {
  const { pending, error, run, setError } = useRun();
  const [body, setBody] = useState(start);
  return (
    <form
      className={styles.stack}
      data-testid={testId}
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => send(body),
          () => (onEnd ? onEnd() : setBody('')),
        );
      }}
    >
      <TextAreaField
        label={label}
        name="body"
        rows={3}
        maxLength={limit}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          setError(null);
        }}
        hint={hint}
        required
      />
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" busy={pending}>
          {button}
        </Button>
        {onEnd ? (
          <Button size="sm" variant="quiet" disabled={pending} onClick={onEnd}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

// The `key` of the boxes below: opening another person starts another box, never this one.

export function NoteForm({ applicationId }: { applicationId: number }) {
  return (
    <TextForm
      key={applicationId}
      label="Add a private note"
      hint="Only your company’s verified hiring team can read notes. The candidate never sees them."
      button="Save note"
      limit={NOTE_LIMIT}
      testId="note-form"
      send={(body) => addNoteAction(applicationId, body)}
    />
  );
}

/** Your own note: its words can be put right, or it goes. */
export function OwnNote({
  applicationId,
  noteId,
  body,
  children,
}: {
  applicationId: number;
  noteId: number;
  body: string;
  /** Who wrote it, and when. */
  children: ReactNode;
}) {
  const [isEditing, setEditing] = useState(false);
  if (isEditing) {
    return (
      <TextForm
        label="Change your note"
        button="Save"
        limit={NOTE_LIMIT}
        testId="note-edit"
        start={body}
        send={(text) => changeNoteAction(applicationId, noteId, text)}
        onEnd={() => setEditing(false)}
      />
    );
  }
  return (
    <>
      <p>{body}</p>
      {children}
      <div className={styles.row}>
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <ConfirmButton
          label="Delete"
          variant="ghost"
          title="Delete this note?"
          question="It goes for your whole team."
          confirmLabel="Delete"
          keepLabel="Keep it"
          isDestructive
          action={() => changeNoteAction(applicationId, noteId, null)}
        />
      </div>
    </>
  );
}

/** A message inside Rolish. It goes at once: there is no draft to approve. */
function MessageComposer({
  applicationId,
  send,
  note,
  ...rest
}: Pick<ComposerProps, 'label' | 'sendLabel' | 'note' | 'testId' | 'placeholder'> & {
  applicationId: number;
  send: (body: string) => Promise<Result>;
}) {
  const { pending, error, run, setError } = useRun();
  // Kept as they are typed, for this one conversation.
  const { text, setText, clear, backFrom } = useKeptText(`application-message:${applicationId}`);
  return (
    <Composer
      {...rest}
      note={
        <BackAgain when={backFrom} onDrop={clear}>
          {note}
        </BackAgain>
      }
      value={text}
      onChange={(typed) => {
        setText(typed);
        setError(null);
      }}
      limit={MESSAGE_LIMIT}
      isBusy={pending}
      error={error}
      onSend={() => run(() => send(text), clear)}
    />
  );
}

export function HiringMessageForm({ applicationId }: { applicationId: number }) {
  return (
    <MessageComposer
      key={applicationId}
      applicationId={applicationId}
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
      key={applicationId}
      applicationId={applicationId}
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
