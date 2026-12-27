'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import {
  addOutsideOfferAction,
  answerOfferAction,
  makeOfferAction,
  removeOutsideOfferAction,
  updateOutsideOfferAction,
  withdrawOfferAction,
} from '@/app/actions/offers';
import {
  ConfirmButton,
  panelStyles as styles,
  Problem,
  RupeeField,
  useRun,
} from '@/components/forms';
import { Button, Field, SelectField, TextAreaField } from '@/components/ui';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  RATE_PERIOD_TEXT,
  type Engagement,
  type RatePeriod,
} from '@/lib/engagement';
import { parseRupees } from '@/lib/rupees';
import { ESOP_LIMIT, NOT_A_CONTRACT, NOTE_LIMIT, type OfferTerms } from '../types';

export interface OfferFormValues extends OfferTerms {
  startDate: string | null;
  answerBy: string | null;
  note: string;
}

const PERIODS: Record<Exclude<Engagement, 'full_time'>, RatePeriod[]> = {
  contract: ['month', 'day'],
  project: ['project', 'day', 'month'],
};

function TermFields({
  initial,
  startWith,
  side,
}: {
  initial?: OfferFormValues;
  startWith: Engagement;
  side: 'hiring' | 'candidate';
}) {
  const [engagement, setEngagement] = useState(initial?.engagement ?? startWith);
  return (
    <>
      <SelectField
        label="Kind of work"
        name="engagement"
        value={engagement}
        onChange={(event) => setEngagement(event.target.value as Engagement)}
      >
        {ENGAGEMENTS.map((each) => (
          <option key={each} value={each}>
            {ENGAGEMENT_LABEL[each]}
          </option>
        ))}
      </SelectField>
      {engagement === 'full_time' ? (
        <>
          <RupeeField
            label="Fixed pay for a year (₹)"
            name="fixedYearly"
            required
            defaultValue={initial?.fixedYearly ?? ''}
          />
          <div className={styles.pair}>
            <RupeeField
              label="Variable for a year (₹)"
              name="variableYearly"
              hint="If all targets are met"
              defaultValue={initial?.variableYearly ?? ''}
            />
            <RupeeField
              label="Joining bonus (₹)"
              name="joiningBonus"
              hint="Paid once"
              defaultValue={initial?.joiningBonus ?? ''}
            />
          </div>
        </>
      ) : (
        <>
          <div className={styles.pair}>
            <RupeeField label="Rate (₹)" name="rate" required defaultValue={initial?.rate ?? ''} />
            <SelectField
              label="The rate is"
              name="ratePeriod"
              key={engagement}
              defaultValue={initial?.ratePeriod ?? PERIODS[engagement][0]}
            >
              {PERIODS[engagement].map((each) => (
                <option key={each} value={each}>
                  {RATE_PERIOD_TEXT[each]}
                </option>
              ))}
            </SelectField>
          </div>
          <Field
            label={engagement === 'contract' ? 'Length in months' : 'Length in months, if known'}
            name="lengthMonths"
            type="number"
            min={1}
            max={MAX_CONTRACT_MONTHS}
            required={engagement === 'contract'}
            defaultValue={initial?.lengthMonths ?? ''}
          />
        </>
      )}
      <TextAreaField
        label="ESOP, if any"
        name="esopText"
        rows={2}
        maxLength={ESOP_LIMIT}
        defaultValue={initial?.esopText}
        hint={
          side === 'hiring'
            ? 'Number of options, strike price, vesting and exercise window. Rolish shows this as written and puts no value on it.'
            : 'As the company described it. Rolish puts no value on it.'
        }
      />
      <div className={styles.pair}>
        <Field
          label="Start date"
          name="startDate"
          type="date"
          defaultValue={initial?.startDate ?? ''}
        />
        <Field
          label="Answer by"
          name="answerBy"
          type="date"
          defaultValue={initial?.answerBy ?? ''}
        />
      </div>
      <TextAreaField
        label={side === 'hiring' ? 'Note to the candidate' : 'Your notes'}
        name="note"
        rows={3}
        maxLength={NOTE_LIMIT}
        defaultValue={initial?.note}
      />
    </>
  );
}

function termsFrom(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? '');
  // A figure that is not a number goes through as it is, and the server says so.
  const amount = (name: string) => parseRupees(text(name));
  return {
    engagement: text('engagement'),
    fixedYearly: amount('fixedYearly'),
    variableYearly: amount('variableYearly'),
    joiningBonus: amount('joiningBonus'),
    esopText: text('esopText'),
    rate: amount('rate'),
    ratePeriod: text('ratePeriod') || null,
    lengthMonths: text('lengthMonths') ? Number(text('lengthMonths')) : null,
    startDate: text('startDate') || null,
    answerBy: text('answerBy') || null,
    note: text('note'),
  };
}

/** The hiring team records an offer, or changes the terms of the open one. */
export function OfferForm({
  applicationId,
  current,
  startWith = 'full_time',
}: {
  applicationId: number;
  /** The open offer these terms replace. */
  current?: OfferFormValues & { id: number };
  /** What the role was posted as. */
  startWith?: Engagement;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  const label = current ? 'Change the terms' : 'Make an offer';
  if (!isOpen) {
    return (
      <Button size="sm" onClick={() => setIsOpen(true)}>
        {label}
      </Button>
    );
  }
  return (
    <form
      className={styles.form}
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        const input = termsFrom(new FormData(event.currentTarget));
        run(
          () => makeOfferAction(applicationId, input, current?.id ?? null),
          () => setIsOpen(false),
        );
      }}
    >
      <TermFields initial={current} startWith={startWith} side="hiring" />
      <p className={styles.small}>{NOT_A_CONTRACT}</p>
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          {current ? 'Send the new terms' : 'Send this offer'}
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function WithdrawOffer({ offerId }: { offerId: number }) {
  return (
    <ConfirmButton
      label="Withdraw"
      question="Withdraw this offer? The candidate is told and can no longer accept it."
      confirmLabel="Yes, withdraw it"
      keepLabel="Keep it open"
      isDestructive
      action={() => withdrawOfferAction(offerId)}
    />
  );
}

/** Accept or decline, each with one more question first. */
export function AnswerOffer({
  offerId,
  canAccept,
  summary,
}: {
  offerId: number;
  canAccept: boolean;
  /** The terms in a line, repeated where the candidate says yes. */
  summary: ReactNode;
}) {
  return (
    <>
      {canAccept ? (
        <ConfirmButton
          label="Accept offer"
          variant="primary"
          title="Accept these terms?"
          question={
            <>
              <b>{summary}</b>
              <br />
              The hiring team is told. This is not a signed contract: read the letter or contract
              they send before you resign from anything.
            </>
          }
          confirmLabel="Yes, accept"
          action={() => answerOfferAction(offerId, 'accepted')}
        />
      ) : null}
      <ConfirmButton
        variant="ghost"
        label="Decline"
        question="Decline this offer? The hiring team is told. To change your mind later you would have to write to them."
        confirmLabel="Yes, decline"
        isDestructive
        action={() => answerOfferAction(offerId, 'declined')}
      />
    </>
  );
}

/** An offer from elsewhere: add one, or change one already added. */
export function AddOutsideOffer({
  pitchId,
  current,
}: {
  /** The pitch it came from. The names are then known. */
  pitchId?: number;
  current?: OfferFormValues & {
    id: number;
    pitchId: number | null;
    companyName: string;
    roleTitle: string;
  };
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { pending, error, run } = useRun();
  const pitch = current?.pitchId ?? pitchId ?? null;
  if (!isOpen) {
    return (
      <Button size="sm" onClick={() => setIsOpen(true)}>
        {current ? 'Edit' : 'Add an offer'}
      </Button>
    );
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      ...termsFrom(form),
      ...(pitch === null ? {} : { pitchId: pitch }),
      companyName: String(form.get('company') ?? ''),
      roleTitle: String(form.get('role') ?? ''),
    };
    run(
      () => (current ? updateOutsideOfferAction(current.id, input) : addOutsideOfferAction(input)),
      () => setIsOpen(false),
    );
  };
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      aria-label={current ? 'Edit the offer' : 'Add an offer from elsewhere'}
    >
      {pitch === null ? (
        <div className={styles.pair}>
          <Field
            label="Company"
            name="company"
            required
            maxLength={200}
            defaultValue={current?.companyName}
          />
          <Field
            label="Role"
            name="role"
            required
            maxLength={300}
            defaultValue={current?.roleTitle}
          />
        </div>
      ) : null}
      <TermFields initial={current} startWith="full_time" side="candidate" />
      <p className={styles.small}>Only you see this. No company is told.</p>
      <Problem error={error} />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" busy={pending}>
          Save offer
        </Button>
        <Button size="sm" variant="quiet" onClick={() => setIsOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function RemoveOutsideOffer({ offerId }: { offerId: number }) {
  return (
    <ConfirmButton
      variant="ghost"
      label="Remove"
      question="Remove this offer from your list?"
      confirmLabel="Yes, remove it"
      keepLabel="Keep it"
      isDestructive
      action={() => removeOutsideOfferAction(offerId)}
    />
  );
}
