'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  approveDraftAction,
  cancelFollowUpsAction,
  discardDraftAction,
  dismissAnswerAction,
  markConversationSeenAction,
  requestDraftAction,
  requestReplyDraftAction,
  saveDraftAction,
  saveReplyDraftAction,
  sendDraftAction,
  setPageEnabledAction,
  setReplyCategoryAction,
  settleSendAction,
} from '@/app/actions/outreach';
import { isUnreached, reach } from '@/components/forms';
import { unsavedAt, useKeptText, useUnsaved } from '@/components/forms/unsaved';
import { BackAgain, UnsavedBack, UnsavedNote } from '@/components/forms/UnsavedNote';
import {
  Button,
  Composer,
  Dialog,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  type ButtonSize,
  type ButtonVariant,
} from '@/components/ui';
import { REPLY_CATEGORIES, type ReplyCategory } from '../constants';
import { MESSAGE_BODY_LIMIT, REPLY_CATEGORY_LABEL } from '../types';
import styles from './outreach.module.css';

type Result = { ok: true } | { ok: false; error: string };

/** Run a server action, keep its error to show, and re-read the screen either way. */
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
        // What is on screen may be what was refused: a draft that has changed since, say.
        if (!isUnreached(result)) router.refresh();
        return;
      }
      after?.();
      router.refresh();
    });
  };
  return { pending, error, run };
}

function Problem({ error }: { error: string | null }) {
  return (
    <p role="alert" className={styles.formError} hidden={!error}>
      {error}
    </p>
  );
}

/** Re-read the screen every few seconds while background work is under way. */
export function AutoRefresh({ seconds = 2 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}

/** Tell the server the caller has opened this conversation, once. */
export function SeenMarker({ pitchId }: { pitchId: number }) {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    void reach(() => markConversationSeenAction(pitchId)).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [pitchId, router]);
  return null;
}

/** Put in the newest entry of a conversation: opens the page there when it is out of sight. */
export function NewestInView() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const entry = mark.current?.parentElement;
    if (!entry || entry.getBoundingClientRect().bottom < window.innerHeight * 0.7) return;
    entry.scrollIntoView({ block: 'start' });
  }, []);
  return <span ref={mark} hidden />;
}

const ACTIONS = {
  requestDraft: requestDraftAction,
  requestReplyDraft: requestReplyDraftAction,
  approveDraft: approveDraftAction,
  sendDraft: sendDraftAction,
  discardDraft: discardDraftAction,
  cancelFollowUps: cancelFollowUpsAction,
  dismissAnswer: dismissAnswerAction,
} as const;

/**
 * Send takes the place of Approve as soon as a text is approved. For its first moment on
 * the screen it does nothing, so a second click meant for Approve cannot send an email.
 */
const SEND_WAIT_MS = 700;
export function useSettled(isNeeded: boolean): boolean {
  const [isSettled, setSettled] = useState(!isNeeded);
  useEffect(() => {
    if (!isNeeded) return;
    const timer = setTimeout(() => setSettled(true), SEND_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isNeeded]);
  return isSettled;
}

/** One button for one action on one record. The error, if any, shows under it. */
export function ActionButton({
  action,
  id,
  seen,
  children,
  variant = 'outline',
  size = 'sm',
  testId,
  confirm,
}: {
  action: keyof typeof ACTIONS;
  id: number;
  /** For approving: the fingerprint of the message on the screen. A changed one is not approved. */
  seen?: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  testId?: string;
  /** Ask before doing it, in these words. */
  confirm?: string;
}) {
  const { pending, error, run } = useRun();
  const isSettled = useSettled(action === 'sendDraft');
  const [isAsking, setIsAsking] = useState(false);
  const doIt = () =>
    run(
      () => (action === 'approveDraft' ? approveDraftAction(id, seen) : ACTIONS[action](id)),
      () => setIsAsking(false),
    );
  return (
    <>
      <Button
        variant={variant}
        size={size}
        busy={pending}
        disabled={!isSettled}
        data-testid={testId}
        aria-haspopup={confirm ? 'dialog' : undefined}
        onClick={confirm ? () => setIsAsking(true) : doIt}
      >
        {children}
      </Button>
      {confirm ? (
        <Dialog
          isAlert
          size="small"
          title={confirm}
          isOpen={isAsking}
          isLocked={pending}
          onClose={() => setIsAsking(false)}
          actions={
            <>
              <Button variant="primary" busy={pending} onClick={doIt}>
                {children}
              </Button>
              <Button
                variant="quiet"
                data-autofocus
                disabled={pending}
                onClick={() => setIsAsking(false)}
              >
                Go back
              </Button>
            </>
          }
        >
          {error ? <Problem error={error} /> : null}
        </Dialog>
      ) : (
        <Problem error={error} />
      )}
    </>
  );
}

/** The two answers to "did this email go?". */
export function SettleButtons({ messageId }: { messageId: number }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <div className={styles.row}>
        <Button
          size="sm"
          busy={pending}
          data-testid="settle-sent"
          onClick={() => run(() => settleSendAction(messageId, 'sent'))}
        >
          It is in my Sent folder
        </Button>
        <Button
          size="sm"
          busy={pending}
          data-testid="settle-not-sent"
          onClick={() => run(() => settleSendAction(messageId, 'not_sent'))}
        >
          It is not there
        </Button>
      </div>
      <Problem error={error} />
    </>
  );
}

/** Edit a follow-up's subject and text. Saving cancels any approval. */
export function DraftEditor({
  messageId,
  subject,
  isSubjectFixed = false,
  body,
  label,
}: {
  messageId: number;
  subject: string;
  /** It belongs to a thread that has one already. */
  isSubjectFixed?: boolean;
  body: string;
  label: string;
}) {
  const { pending, error, run } = useRun();
  const { kept, keep, drop } = useUnsaved(`message:${messageId}`);
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ subject, body });
  const [backFrom, setBackFrom] = useState<string | null>(null);
  // The text on the page names itself: a text saved or drafted since is another one.
  const base = `${subject}\n${body}`;
  const [begunFrom, setBegunFrom] = useState(base);
  const goOn = (words: NonNullable<typeof kept>) => {
    setValues({ subject: words.texts.subject ?? '', body: words.texts.body ?? '' });
    setBegunFrom(base);
    setBackFrom(unsavedAt(words));
    setOpen(true);
  };
  const isKeptNewest = kept?.base === base;
  const hasLooked = useRef(false);
  useEffect(() => {
    if (kept === undefined || hasLooked.current) return;
    const timer = setTimeout(() => {
      hasLooked.current = true;
      if (kept && isKeptNewest) goOn(kept);
    });
    return () => clearTimeout(timer);
    // Looked at once, when the browser has answered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, isKeptNewest]);
  const change = (next: typeof values) => {
    setValues(next);
    if (next.subject === subject && next.body === body) drop();
    else keep(next, begunFrom);
  };
  if (kept && !open && !isKeptNewest) {
    return (
      <UnsavedNote
        when={unsavedAt(kept)}
        what="this message"
        text={[kept.texts.subject, kept.texts.body].filter(Boolean).join('\n\n')}
        isOlder
        onOpen={() => goOn(kept)}
        onDrop={drop}
      />
    );
  }
  return (
    <details
      className={styles.editor}
      open={open}
      onToggle={(event) => {
        const isOpen = event.currentTarget.open;
        // Opened by a press: what is on the page now, or what they had typed over it.
        if (isOpen && !open && !kept) {
          setValues({ subject, body });
          setBegunFrom(base);
          setBackFrom(null);
        }
        setOpen(isOpen);
      }}
    >
      <summary data-testid="edit-draft">{label}</summary>
      <form
        className={styles.editorBody}
        onSubmit={(event) => {
          event.preventDefault();
          run(
            () => saveDraftAction(messageId, values),
            () => {
              drop();
              setOpen(false);
            },
          );
        }}
      >
        {backFrom && kept ? <UnsavedBack when={backFrom} /> : null}
        <Field
          name="subject"
          label="Subject"
          value={values.subject}
          maxLength={200}
          readOnly={isSubjectFixed}
          hint={
            isSubjectFixed ? 'It stays the same, so the email lands in the same thread.' : undefined
          }
          onChange={(event) => change({ ...values, subject: event.target.value })}
        />
        <TextAreaField
          name="body"
          label="Message"
          rows={8}
          value={values.body}
          maxLength={MESSAGE_BODY_LIMIT}
          hint="Your own words are not checked against your profile. Saving cancels any approval."
          onChange={(event) => change({ ...values, body: event.target.value })}
        />
        <Problem error={error} />
        <div className={styles.row}>
          <Button type="submit" variant="primary" size="sm" busy={pending}>
            Save text
          </Button>
          {kept ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                drop();
                setValues({ subject, body });
                setOpen(false);
              }}
            >
              Drop my changes
            </Button>
          ) : null}
        </div>
      </form>
    </details>
  );
}

/** Write a reply on a conversation. It makes a draft and opens it to look over; it sends nothing. */
export function ReplyBox({
  pitchId,
  canUseAi,
  onSaved,
}: {
  pitchId: number;
  canUseAi: boolean;
  onSaved: () => void;
}) {
  const { pending, error, run } = useRun();
  const { text, setText, clear, backFrom } = useKeptText(`reply:${pitchId}`);
  return (
    <Composer
      label="Your reply"
      placeholder="Write your reply"
      name="reply"
      value={text}
      onChange={setText}
      limit={MESSAGE_BODY_LIMIT}
      onSend={() =>
        run(
          () => saveReplyDraftAction(pitchId, { body: text }),
          () => {
            clear();
            onSaved();
          },
        )
      }
      sendLabel="Review reply"
      sendTestId="save-reply"
      isBusy={pending}
      error={error}
      note={
        <BackAgain when={backFrom} onDrop={clear}>
          You see exactly what goes, and to whom, before you send it.
        </BackAgain>
      }
      assist={
        canUseAi ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            data-testid="ai-reply"
            onClick={() => run(() => requestReplyDraftAction(pitchId))}
          >
            <Icon name="idea" size="sm" />
            Draft for me
          </Button>
        ) : null
      }
    />
  );
}

/** Correct how a reply was sorted. */
export function CategoryForm({ replyId, current }: { replyId: number; current: ReplyCategory }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <SelectField
        name={`category-${replyId}`}
        label="What kind of reply is this?"
        value={current}
        disabled={pending}
        onChange={(event) => run(() => setReplyCategoryAction(replyId, event.target.value))}
      >
        {REPLY_CATEGORIES.map((item) => (
          <option key={item} value={item}>
            {REPLY_CATEGORY_LABEL[item]}
          </option>
        ))}
      </SelectField>
      <Problem error={error} />
    </>
  );
}

export function PageToggle({ pitchId, isEnabled }: { pitchId: number; isEnabled: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <>
      <Button
        size="sm"
        busy={pending}
        data-testid="page-toggle"
        onClick={() => run(() => setPageEnabledAction(pitchId, !isEnabled))}
      >
        {isEnabled ? 'Turn the page off' : 'Turn the page on'}
      </Button>
      <Problem error={error} />
    </>
  );
}

/**
 * LinkedIn and WhatsApp. Both are done by the candidate, in their own app: Rolish copies a
 * short message and opens the site, and records only that the button was pressed. The
 * phone number stays in this browser: the WhatsApp link is built here at the moment of
 * the click and is never sent to Rolish.
 */
export function ChannelButtons({ pitchId, text }: { pitchId: number; text: string }) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');

  const record = (channel: 'linkedin' | 'whatsapp') => {
    // `keepalive`: the phone is switching to another app, and this must still arrive.
    void fetch(`/api/pitches/${pitchId}/opened/${channel}`, { method: 'POST', keepalive: true })
      .then(() => router.refresh())
      .catch(() => undefined);
  };

  const openLinkedIn = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(text);
      setNote('Message copied. Paste it into a LinkedIn message.');
    } catch {
      setNote('Could not copy automatically. Select the message above and copy it.');
    }
    window.open('https://www.linkedin.com/', '_blank', 'noopener,noreferrer');
    record('linkedin');
  };

  const openWhatsApp = () => {
    const digits = phone.replace(/[^\d]/g, '');
    if (digits.length < 8 || digits.length > 15) {
      setError('Type the full number with its country code, for example 91 followed by 10 digits.');
      return;
    }
    setError(null);
    setNote('WhatsApp opened with the message filled in. You send it there yourself.');
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    );
    record('whatsapp');
  };

  return (
    <div className={styles.editorBody}>
      <div className={styles.letter}>
        <div className={styles.letterBody} data-testid="channel-text">
          {text}
        </div>
      </div>
      <div className={styles.row}>
        <Button size="sm" onClick={openLinkedIn} data-testid="open-linkedin">
          Copy message and open LinkedIn
        </Button>
      </div>
      <Field
        name="whatsapp-number"
        label="Their WhatsApp number"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        value={phone}
        placeholder="Country code and number"
        hint="Only a number you type here is used. It stays in this browser: Rolish does not store or see it."
        onChange={(event) => setPhone(event.target.value)}
      />
      <div className={styles.row}>
        <Button size="sm" onClick={openWhatsApp} data-testid="open-whatsapp">
          Open WhatsApp with this message
        </Button>
      </div>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
      <p role="status" className={styles.small} hidden={!note}>
        {note}
      </p>
    </div>
  );
}
