'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  addOutsideOfferAction,
  answerOfferAction,
  makeOfferAction,
  removeOutsideOfferAction,
  updateOutsideOfferAction,
  withdrawOfferAction,
} from '@/app/actions/offers';
import { ConfirmButton, Problem, RupeeField, useRun } from '@/components/forms';
import {
  Button,
  Drawer,
  Field,
  Icon,
  Segmented,
  SelectField,
  TextAreaField,
} from '@/components/ui';
import { Overlay } from '@/components/ui/Overlay';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  RATE_PERIOD_TEXT,
  type Engagement,
  type RatePeriod,
} from '@/lib/engagement';
import { parseRupees, shortRupees } from '@/lib/rupees';
import { readLetter, type LetterFacts } from '../read-letter';
import { breakdownOf, ESOP_LIMIT, NOT_A_CONTRACT, NOTE_LIMIT, type OfferTerms } from '../types';
import { OfferSheet, type SheetOffer } from './OfferSheet';
import { PayBar, type PostedPay } from './PayBar';
import styles from './sheet.module.css';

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
  posted = null,
}: {
  initial?: Partial<OfferFormValues>;
  startWith: Engagement;
  side: 'hiring' | 'candidate';
  /** What the role was posted with. The hiring team only. */
  posted?: PostedPay | null;
}) {
  const [engagement, setEngagement] = useState(initial?.engagement ?? startWith);
  const esop = (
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
  );
  const startDate = (
    <Field
      label="Start date"
      name="startDate"
      type="date"
      defaultValue={initial?.startDate ?? ''}
    />
  );
  const answerBy = (
    <Field label="Answer by" name="answerBy" type="date" defaultValue={initial?.answerBy ?? ''} />
  );
  const note = (
    <TextAreaField
      label={side === 'hiring' ? 'Note to the candidate' : 'Your notes'}
      name="note"
      rows={3}
      maxLength={NOTE_LIMIT}
      defaultValue={initial?.note}
    />
  );
  return (
    <>
      <Segmented
        label="Kind of work"
        isBlock
        options={ENGAGEMENTS.map((value) => ({
          value,
          // The whole label does not fit a third of a small phone.
          label: value === 'project' ? 'Project' : ENGAGEMENT_LABEL[value],
        }))}
        current={engagement}
        onChange={setEngagement}
      />
      <input type="hidden" name="engagement" value={engagement} />
      {engagement === 'full_time' ? (
        <>
          {side === 'hiring' ? (
            <PayBar posted={posted} defaultValue={initial?.fixedYearly ?? null} />
          ) : (
            <RupeeField
              label="Fixed pay for a year (₹)"
              name="fixedYearly"
              required
              defaultValue={initial?.fixedYearly ?? ''}
            />
          )}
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
      {side === 'hiring' ? (
        <>
          {answerBy}
          {/* Nothing in here is required, so a closed fold never stops the form. */}
          <details
            className={styles.fold}
            open={Boolean(initial?.esopText || initial?.note || initial?.startDate) || undefined}
          >
            <summary>
              ESOP, start date and a note
              <Icon name="down" size="sm" />
            </summary>
            <div>
              {esop}
              {startDate}
              {note}
            </div>
          </details>
        </>
      ) : (
        <>
          {esop}
          <div className={styles.pair}>
            {startDate}
            {answerBy}
          </div>
          {note}
        </>
      )}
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

const CLEAR = { startDate: null, answerBy: null, note: '', source: 'rolish' } as const;

/** What has been typed so far, as the candidate's page would show it. Null: no pay yet. */
function asTyped(form: HTMLFormElement): SheetOffer | null {
  const typed = termsFrom(new FormData(form));
  const known = (amount: number | null) => (Number.isNaN(amount) ? null : amount);
  const terms = {
    ...typed,
    source: 'rolish' as const,
    engagement: typed.engagement as Engagement,
    ratePeriod: typed.ratePeriod as RatePeriod | null,
    fixedYearly: known(typed.fixedYearly),
    variableYearly: known(typed.variableYearly),
    joiningBonus: known(typed.joiningBonus),
    rate: known(typed.rate),
  };
  return breakdownOf(terms).lines.some((line) => line.key === 'fixed' || line.key === 'rate')
    ? terms
    : null;
}

/** The hiring team records an offer, or changes the terms of the open one. */
export function OfferForm({
  applicationId,
  current,
  startWith = 'full_time',
  posted,
  isMain,
}: {
  applicationId: number;
  /** The open offer these terms replace. */
  current?: OfferFormValues & { id: number };
  /** What the role was posted as. */
  startWith?: Engagement;
  /** The pay on the role's own posting, marked under the bar. */
  posted?: PostedPay | null;
  /** The one filled button of its page. */
  isMain?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [live, setLive] = useState<SheetOffer | null>(null);
  const { pending, error, run, setError } = useRun();
  const formId = useId();
  const label = current ? 'Change the terms' : 'Make an offer';
  const open = () => {
    setLive(current ? { ...CLEAR, ...current } : null);
    setIsOpen(true);
  };
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <>
      <Button
        size={isMain ? 'md' : 'sm'}
        variant={isMain ? 'primary' : 'outline'}
        block={isMain}
        aria-haspopup="dialog"
        onClick={open}
      >
        {label}
      </Button>
      <Overlay
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        labelledBy={`${formId}t`}
        className={styles.composer}
      >
        <div className={styles.composerIn}>
          <header className={styles.composerHead}>
            <h2 id={`${formId}t`}>{label}</h2>
            <Button iconOnly variant="ghost" aria-label="Close" disabled={pending} onClick={close}>
              <Icon name="x" />
            </Button>
          </header>
          <div className={styles.cols}>
            <form
              id={formId}
              className={styles.form}
              aria-label={label}
              // Read from the form itself: whatever changed, the page beside it says the same.
              onInput={(event) => {
                const form = event.currentTarget;
                requestAnimationFrame(() => setLive(asTyped(form)));
              }}
              onClick={(event) => {
                const form = event.currentTarget;
                requestAnimationFrame(() => setLive(asTyped(form)));
              }}
              onSubmit={(event) => {
                event.preventDefault();
                const input = termsFrom(new FormData(event.currentTarget));
                run(() => makeOfferAction(applicationId, input, current?.id ?? null), close);
              }}
            >
              <TermFields initial={current} startWith={startWith} side="hiring" posted={posted} />
            </form>
            <section className={styles.live} aria-label="What the candidate sees">
              <p className={styles.liveName}>
                <Icon name="eye" size="sm" />
                What the candidate sees
              </p>
              <div className={styles.liveCard}>
                {live ? (
                  <OfferSheet offer={live} side="candidate" />
                ) : (
                  <p className={styles.liveEmpty}>
                    Enter the pay and their offer page appears here.
                  </p>
                )}
              </div>
              {live ? null : <p className={styles.private}>{NOT_A_CONTRACT}</p>}
            </section>
          </div>
          <footer className={styles.composerFoot}>
            <Button type="submit" form={formId} variant="primary" busy={pending}>
              {current ? 'Send the new terms' : 'Send this offer'}
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Problem error={error} />
          </footer>
        </div>
      </Overlay>
    </>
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
          size="md"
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
        size="md"
        label="Decline"
        question="Decline this offer? The hiring team is told. To change your mind later you would have to write to them."
        confirmLabel="Yes, decline"
        isDestructive
        action={() => answerOfferAction(offerId, 'declined')}
      />
    </>
  );
}

type OutsideOffer = OfferFormValues & {
  id: number;
  pitchId: number | null;
  companyName: string;
  roleTitle: string;
};

/** An offer from elsewhere: add one, or change one already added. */
export function AddOutsideOffer({
  pitchId,
  current,
  variant = 'outline',
}: {
  /** The pitch it came from. The names are then known. */
  pitchId?: number;
  current?: OutsideOffer;
  variant?: 'outline' | 'ghost';
}) {
  const [isOpen, setIsOpen] = useState(false);
  /** The paste comes first; the fields open from it, or for filling in by hand. */
  const [isOpened, setOpened] = useState(false);
  const hasFields = current !== undefined || isOpened;
  const { pending, error, run, setError } = useRun();
  const formId = useId();
  const pitch = current?.pitchId ?? pitchId ?? null;
  const close = () => {
    setIsOpen(false);
    setOpened(false);
    setError(null);
  };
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
      close,
    );
  };
  return (
    <>
      <Button size="sm" variant={variant} aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
        {current ? null : <Icon name="rupee" size="sm" />}
        {current ? 'Edit' : 'Add an offer'}
      </Button>
      <Drawer
        title={current ? 'Edit the offer' : 'Add an offer'}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            {hasFields ? (
              <Button type="submit" form={formId} variant="primary" busy={pending}>
                Save offer
              </Button>
            ) : null}
            <Button variant="quiet" disabled={pending} onClick={close}>
              Cancel
            </Button>
          </>
        }
      >
        <form id={formId} className={styles.form} onSubmit={submit}>
          <OutsideFields
            current={current}
            isNamed={pitch !== null}
            isOpened={hasFields}
            onOpen={() => setOpened(true)}
          />
          <p className={styles.private}>
            <Icon name="lock" size="sm" />
            Only you see this. No company is told.
          </p>
          <Problem error={error} />
        </form>
      </Drawer>
    </>
  );
}

const FACT: Record<keyof LetterFacts, string> = {
  fixedYearly: 'fixed pay',
  variableYearly: 'variable',
  joiningBonus: 'joining bonus',
};

function OutsideFields({
  current,
  isNamed,
  isOpened,
  onOpen,
}: {
  current?: OutsideOffer;
  isNamed: boolean;
  isOpened: boolean;
  onOpen: () => void;
}) {
  /** What the paste filled in. The fields start again from it. */
  const [read, setRead] = useState<{ times: number; facts: LetterFacts }>({ times: 0, facts: {} });
  const [said, setSaid] = useState<string | null>(null);
  const paste = (text: string) => {
    const facts = readLetter(text);
    const found = (Object.keys(facts) as (keyof LetterFacts)[]).map(
      (key) => `${FACT[key]} ${shortRupees(facts[key] ?? 0)}`,
    );
    setSaid(
      !text.trim()
        ? null
        : found.length > 0
          ? `Filled in ${found.join(', ')}. Check it below.`
          : 'No figure that says what it is. Fill it in below.',
    );
    if (found.length > 0) setRead({ times: read.times + 1, facts });
    if (text.trim()) onOpen();
  };
  return (
    <>
      {current ? null : (
        <div className={styles.paste} data-alone={!isOpened || undefined}>
          <TextAreaField
            label="Paste the offer"
            name="letter"
            rows={2}
            maxLength={20_000}
            placeholder="The email or letter. We pick out the fixed, variable and bonus figures."
            onChange={(event) => paste(event.target.value)}
          />
          <p role="status" className={styles.found} hidden={!said}>
            <Icon name="idea" size="sm" />
            {said}
          </p>
        </div>
      )}
      {isOpened ? (
        <>
          {isNamed ? null : (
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
          )}
          <TermFields
            key={read.times}
            initial={{ ...current, ...read.facts }}
            startWith="full_time"
            side="candidate"
          />
        </>
      ) : (
        <Button size="sm" className={styles.byHand} onClick={onOpen}>
          <Icon name="edit" size="sm" />
          Fill it in by hand
        </Button>
      )}
    </>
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
