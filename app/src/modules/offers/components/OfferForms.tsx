'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  addOutsideOfferAction,
  answerOfferAction,
  makeOfferAction,
  removeOutsideOfferAction,
  updateOutsideOfferAction,
  withdrawOfferAction,
} from '@/app/actions/offers';
import { ConfirmButton, LakhField, Problem, RupeeField, useRun } from '@/components/forms';
import {
  Button,
  Dialog,
  Drawer,
  Field,
  Fieldset,
  Icon,
  Segmented,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { currencyName, HOME_CURRENCY, parseAmount, PAY_CURRENCIES } from '@/lib/currencies';
import { openDeskPart } from '@/lib/desk-part';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  RATE_PERIOD_TEXT,
  TERM_LABEL,
  WORK_TERMS,
  type Engagement,
  type RatePeriod,
  type WorkTerm,
} from '@/lib/engagement';
import { indiaDate } from '@/lib/india-time';
import { parseLakh, parseRupees } from '@/lib/rupees';
import type { ApplicationChoice } from '@/modules/outreach/application-choice';
import {
  useWhichApplication,
  WhichApplicationField,
} from '@/modules/outreach/components/WhichApplication';
import { doubtsOf, postedForAYear, type PostedTerms } from '../doubts';
import { readLetter, sayLetter, type LetterFact, type LetterFacts } from '../read-letter';
import {
  answerByProblem,
  ESOP_LIMIT,
  isSameOffer,
  NOTE_LIMIT,
  offerMoney,
  partProblem,
  sharesProblem,
  startProblem,
  teamOfferProblem,
  type OfferTerms,
} from '../types';
import { OfferSheet } from './OfferSheet';
import { PayBar } from './PayBar';
import styles from './sheet.module.css';

export interface OfferFormValues extends OfferTerms {
  startDate: string | null;
  answerBy: string | null;
  note: string;
}

const PERIODS: Record<Exclude<WorkTerm, 'full_time'>, RatePeriod[]> = {
  contract: ['month', 'day'],
  part_time: ['month', 'day'],
  internship: ['month', 'day'],
  project: ['project', 'day', 'month'],
};

/** A day that is checked once it has been left. */
function DayField({
  value,
  onDay,
  check,
  ...rest
}: {
  label: string;
  name: string;
  value: string;
  onDay: (day: string) => void;
  check: (day: string | null) => string | null;
}) {
  const [isLeft, setLeft] = useState(false);
  return (
    <Field
      {...rest}
      type="date"
      value={value}
      error={isLeft ? check(value || null) : null}
      onBlur={() => setLeft(true)}
      onChange={(event) => {
        onDay(event.target.value);
        setLeft(false);
      }}
    />
  );
}

/** One of a short row, each read at a glance. */
function Row<Value extends string>({
  label,
  options,
  current,
  onChange,
}: {
  label: string;
  options: { value: Value; label: string; name?: string }[];
  current: Value;
  onChange: (value: Value) => void;
}) {
  const id = useId();
  return (
    <div className={styles.row} role="group" aria-labelledby={id}>
      <p id={id}>{label}</p>
      <div>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === current}
            aria-label={option.name}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
/** "US$", "€", "AED": the sign with nothing beside it. */
const signOf = (currency: string) => offerMoney({ currency }, 1).replace(/[\d\s]/g, '');

/** An amount in another currency than rupees: whole, and read back as it will be shown. */
function AmountField({
  currency,
  amount,
  hint,
  ...rest
}: {
  label: string;
  name: string;
  currency: string;
  amount?: number | null;
  hint?: string;
  required?: boolean;
  missing?: string;
}) {
  const [typed, setTyped] = useState(amount ? String(amount) : '');
  const read = parseAmount(typed);
  return (
    <Field
      {...rest}
      before={signOf(currency)}
      inputMode="decimal"
      autoComplete="off"
      maxLength={16}
      value={typed}
      error={Number.isNaN(read) ? 'Enter a whole number, like 150,000.' : null}
      hint={read ? offerMoney({ currency }, read) : hint}
      onChange={(event) => setTyped(event.target.value)}
    />
  );
}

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
  posted?: PostedTerms | null;
}) {
  const [engagement, setEngagement] = useState<WorkTerm>(initial?.engagement ?? startWith);
  const [currency, setCurrency] = useState(initial?.currency ?? HOME_CURRENCY);
  const isHome = currency === HOME_CURRENCY;
  const [fixed, setFixed] = useState(initial?.fixedYearly ?? null);
  const [period, setPeriod] = useState(initial?.ratePeriod ?? null);
  const [start, setStart] = useState(initial?.startDate ?? '');
  const [answer, setAnswer] = useState(initial?.answerBy ?? '');
  const [today] = useState(() => indiaDate(new Date()));
  const isTeam = side === 'hiring';
  /** A part beside the fixed pay: a figure of its own, and in proportion to it. */
  const checkPart = (part: 'variableYearly' | 'joiningBonus') => (rupees: number | null) =>
    partProblem(part === 'joiningBonus' ? 'joining bonus' : 'variable pay', rupees) ??
    (isTeam
      ? sharesProblem({
          fixedYearly: fixed,
          variableYearly: null,
          joiningBonus: null,
          [part]: rupees,
        })
      : null);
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
    <DayField
      label="Start date"
      name="startDate"
      value={start}
      onDay={setStart}
      check={(day) => (isTeam ? startProblem(day, today) : null)}
    />
  );
  const answerBy = (
    <DayField
      label="Answer by"
      name="answerBy"
      value={answer}
      onDay={setAnswer}
      check={(day) => (isTeam ? answerByProblem(day, start || null, today) : null)}
    />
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
  const periods = engagement === 'full_time' ? [] : PERIODS[engagement];
  const ratePeriod = period && periods.includes(period) ? period : (periods[0] ?? 'month');
  return (
    <>
      {isTeam ? (
        <Segmented
          label="Kind of work"
          isBlock
          options={ENGAGEMENTS.map((value) => ({
            value,
            // The whole label does not fit a third of a small phone.
            label: value === 'project' ? 'Project' : ENGAGEMENT_LABEL[value],
          }))}
          current={engagement as Engagement}
          onChange={setEngagement}
        />
      ) : (
        <>
          <Row
            label="Kind of work"
            options={WORK_TERMS.map((value) => ({ value, label: TERM_LABEL[value] }))}
            current={engagement}
            onChange={setEngagement}
          />
          <Row
            label="Paid in"
            options={PAY_CURRENCIES.map((value) => ({
              value,
              label: signOf(value),
              name: currencyName(value),
            }))}
            current={currency}
            onChange={setCurrency}
          />
        </>
      )}
      <input type="hidden" name="engagement" value={engagement} />
      <input type="hidden" name="currency" value={currency} />
      {engagement === 'full_time' && !isHome ? (
        <>
          <AmountField
            label="Fixed pay for a year"
            name="fixedYearly"
            required
            missing="Enter the fixed pay for a year."
            currency={currency}
            amount={initial?.fixedYearly}
          />
          <div className={styles.pair}>
            <AmountField
              label="Variable for a year"
              name="variableYearly"
              hint="If all targets are met"
              currency={currency}
              amount={initial?.variableYearly}
            />
            <AmountField
              label="Joining bonus"
              name="joiningBonus"
              hint="Paid once"
              currency={currency}
              amount={initial?.joiningBonus}
            />
          </div>
        </>
      ) : engagement === 'full_time' ? (
        <>
          {side === 'hiring' ? (
            <PayBar
              posted={posted ? postedForAYear(posted) : null}
              defaultValue={fixed}
              onAmount={setFixed}
            />
          ) : (
            <LakhField
              label="Fixed pay for a year"
              name="fixedYearly"
              required
              missing="Enter the fixed pay for a year, in lakh."
              rupees={initial?.fixedYearly}
            />
          )}
          <div className={styles.pair}>
            <LakhField
              label="Variable for a year"
              name="variableYearly"
              hint="In lakh, if all targets are met"
              check={checkPart('variableYearly')}
              rupees={initial?.variableYearly}
            />
            <LakhField
              label="Joining bonus"
              name="joiningBonus"
              hint="In lakh, paid once"
              period="once"
              check={checkPart('joiningBonus')}
              rupees={initial?.joiningBonus}
            />
          </div>
        </>
      ) : (
        <>
          <div className={styles.pair}>
            {isHome ? (
              <RupeeField
                label={engagement === 'internship' ? 'Stipend (₹)' : 'Rate (₹)'}
                name="rate"
                required
                missing="Enter the rate, in rupees."
                period={ratePeriod}
                defaultValue={initial?.rate ?? ''}
              />
            ) : (
              <AmountField
                label={engagement === 'internship' ? 'Stipend' : 'Rate'}
                name="rate"
                required
                missing="Enter the rate."
                currency={currency}
                amount={initial?.rate}
              />
            )}
            <SelectField
              label="Paid"
              name="ratePeriod"
              value={ratePeriod}
              onChange={(event) => setPeriod(event.target.value as RatePeriod)}
            >
              {periods.map((each) => (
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
  const currency = text('currency') || HOME_CURRENCY;
  const isHome = currency === HOME_CURRENCY;
  const lakh = (name: string) => (isHome ? parseLakh : parseAmount)(text(name));
  return {
    engagement: text('engagement') as WorkTerm,
    currency,
    fixedYearly: lakh('fixedYearly'),
    variableYearly: lakh('variableYearly'),
    joiningBonus: lakh('joiningBonus'),
    esopText: text('esopText'),
    rate: (isHome ? parseRupees : parseAmount)(text('rate')),
    ratePeriod: (text('ratePeriod') || null) as RatePeriod | null,
    lengthMonths: text('lengthMonths') ? Number(text('lengthMonths')) : null,
    startDate: text('startDate') || null,
    answerBy: text('answerBy') || null,
    note: text('note'),
  };
}

type Typed = ReturnType<typeof termsFrom>;
const NOTHING_POSTED: PostedTerms = { engagement: null, pay: null };

/**
 * The hiring team records an offer, or changes the terms of the open one. Two steps: the terms,
 * then the page the candidate will read, with whatever has to be meant on purpose beside it.
 */
export function OfferForm({
  applicationId,
  candidateName,
  current,
  startWith = 'full_time',
  posted = NOTHING_POSTED,
  openInterview = null,
  isMain,
}: {
  applicationId: number;
  candidateName: string;
  /** The open offer these terms replace. */
  current?: OfferFormValues & { id: number };
  /** What the role was posted as. */
  startWith?: Engagement;
  /** What the role's own posting says. Its pay is marked under the bar. */
  posted?: PostedTerms;
  /** An interview still to come, in a sentence: "An interview is booked for ..." */
  openInterview?: string | null;
  /** The one filled button of its page. */
  isMain?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  /** The terms as they will be sent. Null: still being filled in. */
  const [checked, setChecked] = useState<Typed | null>(null);
  const { pending, error, run, setError } = useRun();
  const formId = useId();
  const toast = useToast();
  const top = useRef<HTMLDivElement>(null);
  const label = current ? 'Change the terms' : 'Make an offer';
  const close = () => {
    setIsOpen(false);
    setChecked(null);
    setError(null);
  };
  const doubts = checked ? doubtsOf(checked, { posted, current }) : [];

  useEffect(() => {
    // The other step takes the place of this one: the keyboard goes with it.
    if (checked) top.current?.focus();
  }, [checked]);

  return (
    <>
      <Button
        size={isMain ? 'md' : 'sm'}
        variant={isMain ? 'primary' : 'outline'}
        block={isMain}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
      <Dialog
        title={
          checked
            ? `What ${candidateName} will read`
            : current
              ? `Change the terms for ${candidateName}`
              : `Make an offer to ${candidateName}`
        }
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          checked ? (
            <>
              <Button type="submit" form={`${formId}s`} variant="primary" busy={pending}>
                {current ? 'Send the new terms' : 'Send this offer'}
              </Button>
              <Button
                variant="quiet"
                disabled={pending}
                onClick={() => {
                  setChecked(null);
                  setError(null);
                }}
              >
                Go back and change it
              </Button>
            </>
          ) : (
            <>
              <Button type="submit" form={formId} variant="primary">
                Check the offer
              </Button>
              <Button variant="quiet" onClick={close}>
                Cancel
              </Button>
            </>
          )
        }
      >
        <form
          id={formId}
          className={styles.form}
          aria-label={label}
          // Kept on the page while the offer is checked, so that going back loses nothing.
          hidden={checked !== null}
          // What was wrong may be right now. It is asked again on the way on.
          onChange={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            const typed = termsFrom(new FormData(event.currentTarget));
            const problem =
              teamOfferProblem(typed, indiaDate(new Date())) ??
              (current && isSameOffer(current, typed)
                ? 'These are the terms they already have. Change something first.'
                : null);
            setError(problem);
            if (!problem) setChecked(typed);
          }}
        >
          <TermFields initial={current} startWith={startWith} side="hiring" posted={posted} />
          {checked ? null : <Problem error={error} />}
        </form>
        {checked ? (
          <form
            id={`${formId}s`}
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              const chosen = new FormData(event.currentTarget);
              const interviews = chosen.get('interviews');
              run(
                () =>
                  makeOfferAction(applicationId, checked, current?.id ?? null, {
                    meant: chosen.getAll('meant').map(String),
                    ...(interviews === null ? {} : { interviews }),
                  }),
                () => {
                  close();
                  openDeskPart('offer');
                  toast(
                    current
                      ? `New terms sent to ${candidateName}. The earlier ones no longer stand.`
                      : `Offer sent to ${candidateName}. You hear when they answer.`,
                    { duration: 6000 },
                  );
                },
              );
            }}
          >
            <div ref={top} tabIndex={-1} className={styles.checked} data-testid="offer-check">
              <OfferSheet offer={{ ...checked, source: 'rolish' }} side="candidate" />
            </div>
            {doubts.map((doubt) => (
              <Fieldset
                key={doubt.key}
                className={styles.outside}
                missing="Tick this if you mean it, or go back and change it."
              >
                <p>
                  <Icon name="info" size="sm" />
                  <span>{doubt.text}</span>
                </p>
                <label className={styles.tick}>
                  <input type="checkbox" name="meant" value={doubt.key} required />
                  {doubt.meant}
                </label>
              </Fieldset>
            ))}
            {openInterview ? (
              <Fieldset className={styles.keep} missing="Choose what happens to the interview.">
                <legend>{openInterview}</legend>
                <label className={styles.tick}>
                  <input type="radio" name="interviews" value="keep" required />
                  Keep the interview
                </label>
                <label className={styles.tick}>
                  <input type="radio" name="interviews" value="cancel" />
                  Cancel the interview. They are told that it is off
                </label>
              </Fieldset>
            ) : null}
            <p className={styles.private}>
              Nothing has gone yet. Once you send it, they can accept, decline or write back.
            </p>
            <Problem error={error} />
          </form>
        ) : null}
      </Dialog>
    </>
  );
}

export function WithdrawOffer({ offerId }: { offerId: number }) {
  return (
    <ConfirmButton
      label="Withdraw"
      question="Withdraw this offer? The candidate is told and can no longer accept it."
      confirmLabel="Withdraw the offer"
      keepLabel="Do not withdraw"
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
  applications,
  current,
  variant = 'outline',
  label = 'Add an offer',
  size = 'sm',
}: {
  /** The pitch it came from. The names are then known. */
  pitchId?: number;
  /** Where the pitch is not known: the current ones, to say which it belongs to. */
  applications?: ApplicationChoice[];
  current?: OutsideOffer;
  variant?: 'outline' | 'ghost' | 'primary';
  label?: string;
  size?: 'sm' | 'md';
}) {
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  /** The paste comes first; the fields open from it, or for filling in by hand. */
  const [isOpened, setOpened] = useState(false);
  const hasFields = current !== undefined || isOpened;
  const { pending, error, run, setError } = useRun();
  const formId = useId();
  const which = useWhichApplication({ applications, kind: 'offer', current });
  const isAsked = pitchId === undefined && applications !== undefined;
  const pitch = isAsked ? which.pitchId : (current?.pitchId ?? pitchId ?? null);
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
      ({ joined }) => {
        close();
        toast(
          isAsked && joined
            ? `Offer saved with your application to ${joined}. Only you see it.`
            : 'Offer saved. Only you see it.',
        );
      },
    );
  };
  return (
    <>
      <Button
        size={size}
        variant={variant}
        aria-haspopup="dialog"
        onClick={() => {
          // The list may have changed since the page was drawn.
          which.reset();
          setIsOpen(true);
        }}
      >
        {current ? null : <Icon name="rupee" size="sm" />}
        {current ? 'Edit' : label}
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
          {isAsked ? <WhichApplicationField which={which} /> : null}
          <OutsideFields
            current={current}
            isNamed={isAsked ? !which.isNone : pitch !== null}
            isOpened={hasFields}
            onOpen={() => setOpened(true)}
            onText={(text, company) => (isAsked ? !which.readText(text, company) : pitch !== null)}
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

/** The boxes a paste can fill. */
const FILLS = [
  'company',
  'role',
  'fixedYearly',
  'variableYearly',
  'joiningBonus',
  'startDate',
  'answerBy',
] as const satisfies LetterFact[];
type Filled = { company: string; role: string } & OfferFormValues;

const isFigure = (value: unknown) => typeof value !== 'number' || Number.isFinite(value);

function OutsideFields({
  current,
  isNamed,
  isOpened,
  onOpen,
  onText,
}: {
  current?: OutsideOffer;
  isNamed: boolean;
  isOpened: boolean;
  onOpen: () => void;
  /** Says whether the company and role are known from an application, with this text read. */
  onText: (text: string, company?: string) => boolean;
}) {
  /** What the paste filled in. The fields start again from it. */
  const [read, setRead] = useState<{
    times: number;
    facts: LetterFacts;
    values: Partial<Filled>;
  }>({ times: 0, facts: {}, values: {} });
  const [said, setSaid] = useState<string[]>([]);
  const paste = (text: string, form: HTMLFormElement | null) => {
    const facts = readLetter(text, indiaDate(new Date()));
    const isKnown = onText(text, facts.company);
    // What was typed by hand stays; what an earlier paste filled in gives way.
    const values: Record<string, unknown> = {};
    if (isOpened && form) {
      const data = new FormData(form);
      const typed = {
        ...termsFrom(data),
        company: String(data.get('company') ?? ''),
        role: String(data.get('role') ?? ''),
      };
      for (const [name, value] of Object.entries(typed)) if (isFigure(value)) values[name] = value;
    }
    const isYearly = !values.engagement || values.engagement === 'full_time';
    const figures = [values.fixedYearly, values.variableYearly, values.joiningBonus, values.rate];
    // Their own figures keep the currency they were typed in.
    if (!isOpened || figures.every((figure) => !figure || figure === read.facts.fixedYearly))
      values.currency = facts.currency ?? HOME_CURRENCY;
    const isOther = (values.currency ?? HOME_CURRENCY) !== (facts.currency ?? HOME_CURRENCY);
    const filled: LetterFact[] = [];
    let hasChanged = false;
    for (const fact of FILLS) {
      if (isKnown && (fact === 'company' || fact === 'role')) continue;
      if ((!isYearly || isOther) && typeof facts[fact] === 'number') continue;
      const was = values[fact] || null;
      if (was && was !== read.facts[fact]) continue;
      values[fact] = facts[fact] ?? null;
      if (facts[fact]) filled.push(fact);
      if (values[fact] !== was) hasChanged = true;
    }
    setSaid(text.trim() ? sayLetter(facts, filled) : []);
    setRead({ times: read.times + (hasChanged ? 1 : 0), facts, values });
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
            placeholder="The email or letter. We pick out the company, the role, the pay and the dates."
            onChange={(event) => paste(event.target.value, event.target.form)}
          />
          <p role="status" className={styles.found} hidden={said.length === 0}>
            <Icon name="idea" size="sm" />
            <span>
              {said.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          </p>
        </div>
      )}
      {isOpened ? (
        <>
          {isNamed ? null : (
            <div className={styles.pair} key={`names-${read.times}`}>
              <Field
                label="Company"
                name="company"
                required
                maxLength={200}
                defaultValue={current?.companyName ?? read.values.company}
              />
              <Field
                label="Role"
                name="role"
                required
                maxLength={300}
                defaultValue={current?.roleTitle ?? read.values.role}
              />
            </div>
          )}
          <TermFields
            key={read.times}
            initial={{ ...current, ...read.values }}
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
