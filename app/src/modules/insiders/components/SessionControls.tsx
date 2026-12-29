'use client';

import { useState } from 'react';
import {
  askToMoveAction,
  cancelSessionAction,
  giveFeedbackAction,
  moveSessionAction,
  objectToAbsenceAction,
  payForSessionAction,
  releaseHoldAction,
  sayAbsentAction,
  setMeetingLinkAction,
} from '@/app/actions/insiders';
import { Button, Dialog, Field, Fieldset, TextAreaField } from '@/components/ui';
import type { Checkout } from '@/ports/payments';
import {
  CANDIDATE_TERMS,
  COMMENT_MAX,
  formatPaise,
  LINK_MAX,
  REFERRAL_ANSWER_LABEL,
  type PaymentsMode,
  REFERRAL_ANSWERS,
  testMark,
} from '../constants';
import styles from './insiders.module.css';
import { SlotPicker } from './SlotPicker';
import { useRun } from './use-run';

function Problem({ error }: { error: string | null }) {
  return error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;
}

/** Leave for the payment page. It only takes a posted form, so one is made and sent. */
function leaveFor({ action, fields }: Checkout): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

export function PayPanel({
  sessionId,
  pricePaise,
  mode,
}: {
  sessionId: number;
  pricePaise: number;
  mode: PaymentsMode;
}) {
  const [isLeaving, setLeaving] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <div className={styles.form}>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
        />
        <span>{CANDIDATE_TERMS}</span>
      </label>
      <Problem error={error} />
      <div className={styles.row}>
        <Button
          variant="primary"
          busy={pending || isLeaving}
          disabled={!agreed}
          onClick={() =>
            run(
              () => payForSessionAction(sessionId, agreed),
              ({ checkout }) => {
                if (!checkout) return;
                setLeaving(true);
                leaveFor(checkout);
              },
            )
          }
        >
          Pay {formatPaise(pricePaise)}
          {testMark(mode)} and book
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => releaseHoldAction(sessionId))}
        >
          Give up this time
        </Button>
      </div>
    </div>
  );
}

/** A button that asks once more, saying what will happen. */
function Confirmed({
  label,
  title,
  question,
  confirm,
  action,
}: {
  label: string;
  title: string;
  question: string;
  confirm: string;
  action: () => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [isOpen, setOpen] = useState(false);
  const { pending, error, run } = useRun();
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        isLocked={pending}
        title={title}
        size="small"
        actions={
          <>
            <Button
              variant="primary"
              busy={pending}
              onClick={() => run(action, () => setOpen(false))}
            >
              {confirm}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Keep it as it is
            </Button>
          </>
        }
      >
        <p>{question}</p>
        <Problem error={error} />
      </Dialog>
    </>
  );
}

export function CancelButton({
  sessionId,
  outcome,
  shownRefundPaise,
}: {
  sessionId: number;
  outcome: string;
  /** The refund named in `outcome`. Null for the insider, who gets none. */
  shownRefundPaise: number | null;
}) {
  return (
    <Confirmed
      label="Cancel session"
      title="Cancel this session?"
      question={outcome}
      confirm="Yes, cancel it"
      action={() => cancelSessionAction(sessionId, shownRefundPaise)}
    />
  );
}

export function AskToMoveButton({ sessionId }: { sessionId: number }) {
  return (
    <Confirmed
      label="Ask to move it"
      title="Ask for another time?"
      question="The candidate picks another of your free times. They can also cancel for a full refund, and then you get no payout. Update your hours first if they changed."
      confirm="Yes, ask"
      action={() => askToMoveAction(sessionId)}
    />
  );
}

export function AbsentButton({ sessionId, other }: { sessionId: number; other: string }) {
  return (
    <Confirmed
      label={`${other} did not come`}
      title={`${other} did not come?`}
      question={`They get 24 hours to say otherwise. If you disagree, a person at Rolish decides.`}
      confirm="Yes, they did not come"
      action={() => sayAbsentAction(sessionId)}
    />
  );
}

export function DisputeButton({ sessionId }: { sessionId: number }) {
  return (
    <Confirmed
      label="That is not right, I was there"
      title="Tell Rolish that you came?"
      question="A person will look at it, and nothing is settled until then."
      confirm="Yes, I was there"
      action={() => objectToAbsenceAction(sessionId)}
    />
  );
}

export function MovePanel({
  sessionId,
  slots,
  movesLeft,
  isAsked,
}: {
  sessionId: number;
  slots: string[];
  movesLeft: number;
  isAsked: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        variant={isAsked ? 'primary' : 'outline'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Move to another time
      </Button>
      <Dialog
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        isLocked={pending}
        title="Pick another time"
        actions={
          <Button
            variant="primary"
            busy={pending}
            disabled={!slot}
            onClick={() =>
              run(
                () => moveSessionAction(sessionId, slot),
                () => setOpen(false),
              )
            }
          >
            Move the session
          </Button>
        }
      >
        <SlotPicker slots={slots} value={slot} onChange={setSlot} />
        {isAsked ? null : (
          <p className={styles.small}>
            You can move this session {movesLeft === 1 ? 'once more' : `${movesLeft} more times`}.
          </p>
        )}
        <Problem error={error} />
      </Dialog>
    </>
  );
}

export function LinkForm({ sessionId, link }: { sessionId: number; link: string | null }) {
  const [isSaved, setSaved] = useState(false);
  const { pending, error, run, setError } = useRun();
  return (
    <form
      className={styles.form}
      onChange={() => {
        setSaved(false);
        setError(null);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('link');
        run(
          () => setMeetingLinkAction(sessionId, value),
          () => setSaved(true),
        );
      }}
    >
      <Field
        label="Meeting link"
        name="link"
        inputMode="url"
        autoComplete="off"
        maxLength={LINK_MAX}
        defaultValue={link ?? ''}
        placeholder="https://"
        error={error}
        hint="Make a meeting in Google Meet, Zoom or Teams with recording off. Use your own account, not your employer’s: work accounts can log who you meet."
      />
      <div className={styles.row}>
        <Button type="submit" busy={pending}>
          Save link
        </Button>
        {isSaved ? (
          <span className={styles.done} role="status">
            Saved
          </span>
        ) : null}
      </div>
    </form>
  );
}

const RATINGS = [
  [1, 'Poor'],
  [2, 'Weak'],
  [3, 'Fine'],
  [4, 'Good'],
  [5, 'Very good'],
] as const;

export function FeedbackForm({ sessionId }: { sessionId: number }) {
  const { pending, error, run } = useRun();
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() =>
          giveFeedbackAction(sessionId, {
            rating: Number(form.get('rating')) || undefined,
            referralAnswer: form.get('referral') ?? undefined,
            comment: form.get('comment'),
          }),
        );
      }}
    >
      <Fieldset className={styles.group}>
        <legend>How useful was it?</legend>
        <div className={styles.chips}>
          {RATINGS.map(([value, label]) => (
            <label key={value} className={styles.chip}>
              <input type="radio" name="rating" value={value} required />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </Fieldset>
      <Fieldset className={styles.group}>
        <legend>
          Did anyone ask for or offer money or a favour for a referral, interview or job?
        </legend>
        {REFERRAL_ANSWERS.map((answer) => (
          <label key={answer} className={styles.check}>
            <input type="radio" name="referral" value={answer} required />
            <span>{REFERRAL_ANSWER_LABEL[answer]}</span>
          </label>
        ))}
      </Fieldset>
      <TextAreaField
        label="Anything else?"
        name="comment"
        rows={3}
        maxLength={COMMENT_MAX}
        hint="Optional. Only Rolish reads your feedback. The insider does not see it."
      />
      <Problem error={error} />
      <div>
        <Button type="submit" variant="primary" busy={pending}>
          Send feedback
        </Button>
      </div>
    </form>
  );
}
