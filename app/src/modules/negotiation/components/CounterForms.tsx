'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  draftCounterAction,
  saveCounterAction,
  sendCounterAction,
} from '@/app/actions/negotiation';
import { saveReplyDraftAction } from '@/app/actions/outreach';
import {
  ConfirmButton,
  panelStyles as styles,
  Problem,
  RupeeField,
  useRun,
} from '@/components/forms';
import { Button, TextAreaField } from '@/components/ui';
import { parseRupees } from '@/lib/rupees';
import { COUNTER_LIMIT, REASONS_LIMIT, type OfferQuestion } from '../types';
import own from './negotiation.module.css';

/** What to ask for, why, and which questions to add. Makes a draft; sends nothing. */
export function AskForm({
  offerId,
  asksFor,
  questions,
  hasCounter,
}: {
  offerId: number;
  asksFor: 'year' | 'rate';
  questions: OfferQuestion[];
  hasCounter: boolean;
}) {
  const { pending, error, run } = useRun();
  const groups = [
    { title: 'Ask about the ESOP', items: questions.filter((each) => each.about === 'esop') },
    { title: 'Ask about the terms', items: questions.filter((each) => each.about === 'terms') },
  ].filter((group) => group.items.length > 0);
  return (
    <form
      className={styles.form}
      aria-label="What you want to ask for"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const amount = (name: string) => parseRupees(String(form.get(name) ?? ''));
        const input = {
          fixedYearly: amount('fixedYearly'),
          joiningBonus: amount('joiningBonus'),
          rate: amount('rate'),
          reasons: String(form.get('reasons') ?? ''),
          questions: form.getAll('question').map(String),
        };
        run(() => draftCounterAction(offerId, input));
      }}
    >
      {asksFor === 'year' ? (
        <div className={styles.pair}>
          <RupeeField label="Fixed pay you want, a year (₹)" name="fixedYearly" />
          <RupeeField label="Joining bonus you want (₹)" name="joiningBonus" />
        </div>
      ) : (
        <RupeeField label="Rate you want (₹)" name="rate" />
      )}
      <TextAreaField
        label="Your reasons, in your words"
        name="reasons"
        rows={3}
        maxLength={REASONS_LIMIT}
        hint="The draft uses only what you type here, the offer and posted pay. It never uses the minimum in your preferences."
      />
      {groups.map((group) => (
        <fieldset key={group.title} className={own.questions}>
          <legend>{group.title}</legend>
          {group.items.map((question) => (
            <label key={question.key} className={own.question}>
              <input type="checkbox" name="question" value={question.key} />
              <span>
                {question.text}
                <small>{question.why}</small>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" busy={pending}>
          {hasCounter ? 'Draft it again' : 'Draft my message'}
        </Button>
        {hasCounter ? (
          <span className={styles.small}>A new draft takes the place of the text below.</span>
        ) : null}
      </div>
    </form>
  );
}

/** The message itself: edit, keep, and send it. Mount again when the saved text changes. */
export function CounterEditor({
  offerId,
  initial,
  sendsTo,
  pitchId,
  isMain,
}: {
  offerId: number;
  initial: string;
  sendsTo: 'thread' | null;
  /** For an outside offer: the pitch whose conversation the message can be put in. */
  pitchId: number | null;
  /** False while the offer can be accepted: that is then the one solid button. */
  isMain: boolean;
}) {
  const [text, setText] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const { pending, error, run } = useRun();
  const router = useRouter();
  const isEmpty = text.trim() === '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Copied. Paste it into your own email or chat.');
    } catch {
      setNote('Could not copy automatically. Select the message and copy it.');
    }
  };
  return (
    <div className={styles.form} data-testid="counter-editor">
      <TextAreaField
        label="Your message"
        name="message"
        rows={initial ? 12 : 5}
        maxLength={COUNTER_LIMIT}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setNote(null);
        }}
        hint="Check every figure and fact. It is your message, and only you can send it."
      />
      <Problem error={error} />
      <div className={styles.row}>
        {sendsTo === 'thread' && !isEmpty ? (
          <ConfirmButton
            label="Send to the hiring team"
            variant={isMain ? 'primary' : 'outline'}
            question="Send this message as it stands? The hiring team reads it in your thread on Rolish. It does not accept or decline the offer."
            confirmLabel="Yes, send it"
            action={() => sendCounterAction(offerId, text)}
          />
        ) : null}
        {sendsTo === null ? (
          <Button size="sm" variant="primary" disabled={isEmpty} onClick={copy}>
            Copy message
          </Button>
        ) : null}
        {sendsTo === null && pitchId !== null ? (
          <Button
            size="sm"
            disabled={isEmpty || pending}
            onClick={() =>
              run(
                () => saveReplyDraftAction(pitchId, { body: text }),
                () => router.push(`/messages/${pitchId}`),
              )
            }
          >
            Use as my email reply
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="quiet"
          disabled={isEmpty || text === initial}
          busy={pending}
          onClick={() => run(() => saveCounterAction(offerId, text))}
        >
          Keep for later
        </Button>
      </div>
      <p className={styles.small} role="status">
        {note}
      </p>
    </div>
  );
}
