'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import {
  draftCounterAction,
  saveCounterAction,
  sendCounterAction,
} from '@/app/actions/negotiation';
import { saveReplyDraftAction } from '@/app/actions/outreach';
import { ConfirmButton, Problem, useRun } from '@/components/forms';
import { Button, Card, Field, Icon, Popover, TextAreaField } from '@/components/ui';
import type { PostedPayPeriod, RatePeriod } from '@/lib/engagement';
import { isInLakh, MOST_POSTED_PAY, payProblem, payReadBack, readPay } from '@/lib/pay-figures';
import { HOME_CURRENCY } from '@/lib/currencies';
import { fullAmount, lakhOf, moneyInWords, shortAmount } from '@/lib/rupees';
import { COUNTER_LIMIT, REASONS_LIMIT, type OfferQuestion } from '../types';
import { composeCounter, plainAsk, type PayFact } from '../words';
import styles from './ask.module.css';

/** What the bar and the message need. Whole units; no private figure is ever in here. */
export interface AskSetup {
  offerId: number;
  /** What every figure here is in. */
  currency: string;
  asksFor: 'year' | 'rate';
  ratePeriod: RatePeriod | null;
  /** The fixed pay or the rate on offer. */
  offered: number;
  offeredJoining: number | null;
  postedRange: { low: number | null; high: number | null } | null;
  similarRange: { low: number; high: number } | null;
  payFacts: PayFact[];
  questions: OfferQuestion[];
  name: string | null;
  /** The message kept earlier and not sent. */
  saved: { body: string; isAiDraft: boolean; key: number } | null;
  sendsTo: 'thread' | null;
  /** For an outside offer: the pitch whose conversation the message can be put in. */
  pitchId: number | null;
  /** False while the offer can be accepted: that is then the one solid button. */
  isMain: boolean;
}

interface AskState {
  setup: AskSetup;
  pay: string;
  joining: string;
  setPay: (typed: string) => void;
  setJoining: (typed: string) => void;
  /** The ask as a figure, once it is more than the offer. */
  wanted: number | null;
  wantedJoining: number | null;
}
const AskContext = createContext<AskState | null>(null);
function useAsk(): AskState {
  const state = useContext(AskContext);
  if (!state) throw new Error('This belongs inside <AskProvider>.');
  return state;
}

/** A figure that asks for more than there is. Anything else asks for nothing. */
function more(amount: number | null, than: number | null, most: number): number | null {
  return amount !== null && amount > (than ?? 0) && amount <= most ? amount : null;
}

/** The bar on the offer and the message beside it move together. */
export function AskProvider({ setup, children }: { setup: AskSetup; children: ReactNode }) {
  const [pay, setPay] = useState('');
  const [joining, setJoining] = useState('');
  return (
    <AskContext
      value={{
        setup,
        pay,
        joining,
        setPay,
        setJoining,
        wanted: more(
          readPay(period(setup), pay, setup.currency),
          setup.offered,
          most(setup, period(setup)),
        ),
        wantedJoining: more(
          readPay('year', joining, setup.currency),
          setup.offeredJoining,
          most(setup, 'year'),
        ),
      }}
    >
      {children}
    </AskContext>
  );
}

const most = ({ currency }: AskSetup, each: PostedPayPeriod) =>
  currency === HOME_CURRENCY ? MOST_POSTED_PAY[each] : 1_000_000_000;
const period = ({ asksFor, ratePeriod }: AskSetup) =>
  asksFor === 'year' ? 'year' : (ratePeriod ?? 'month');

/** Even steps a thumb can land on, and a scale with room for what others state. */
function scaleOf({ offered, postedRange, similarRange }: AskSetup) {
  const step = offered >= 1_000_000 ? 50_000 : offered >= 100_000 ? 5_000 : 500;
  const others = [postedRange?.low, postedRange?.high, similarRange?.low, similarRange?.high]
    .filter((each): each is number => typeof each === 'number')
    // One stray figure must not squeeze the offer into a corner.
    .filter((each) => each > offered * 0.4 && each < offered * 2.5);
  const round = (amount: number, up: boolean) =>
    (up ? Math.ceil : Math.floor)(amount / (step * 10)) * step * 10;
  return {
    step,
    from: Math.max(0, round(Math.min(offered * 0.8, ...others.map((each) => each * 0.95)), false)),
    to: round(Math.max(offered * 1.35, ...others.map((each) => each * 1.05)), true),
  };
}

/** Slide to the pay to ask for. The marks under it are what postings state. */
export function AskBar() {
  const { setup, pay, setPay, joining, setJoining, wanted, wantedJoining } = useAsk();
  const { offered, offeredJoining, postedRange, similarRange, asksFor, currency } = setup;
  const say = (amount: number) => shortAmount(amount, currency);
  const isRupees = currency === HOME_CURRENCY;
  const { from, to, step } = scaleOf(setup);
  const at = (amount: number) =>
    Math.round(Math.min(1, Math.max(0, (amount - from) / (to - from))) * 10_000) / 100;
  const each = period(setup);
  const inLakh = isInLakh(each, currency);
  const typed = readPay(each, pay, currency);
  const isTooLow = pay.trim() !== '' && wanted === null;
  const shown = wanted ?? offered;
  const marks = [
    postedRange && { key: 'posting', name: 'This posting', ...postedRange },
    similarRange && { key: 'similar', name: 'Similar roles', ...similarRange },
  ].filter((mark) => mark !== null);
  /** As the box beside the bar is typed: a year in lakh, a rate in rupees. */
  const write = (rupees: number) =>
    inLakh ? lakhOf(rupees) : rupees.toLocaleString(isRupees ? 'en-IN' : 'en-GB');
  const unit = { before: isRupees ? '₹' : currency, ...(inLakh ? { after: 'lakh' } : {}) };
  return (
    <section className={styles.ask} aria-label="What you would ask for">
      <div className={styles.now}>
        <h2>{asksFor === 'year' ? 'Ask for more fixed pay' : 'Ask for a higher rate'}</h2>
        <p aria-live="polite">
          {wanted ? (
            <>
              <b>{say(wanted)}</b>
              <span className={styles.plus}>
                +{say(wanted - offered)}
                {`, ${Math.max(1, Math.round(((wanted - offered) / offered) * 100))}%`}
              </span>
            </>
          ) : (
            <span>As offered, {say(offered)}</span>
          )}
        </p>
      </div>
      <div className={styles.slider}>
        {/* Drawn with attributes: the security policy allows no inline style. */}
        <svg aria-hidden="true" width="100%" height="36">
          <rect width="100%" height="36" rx="8" className={styles.track} />
          <rect width={`${at(offered)}%`} height="36" rx="8" className={styles.offered} />
          {wanted ? (
            <rect
              x={`${at(offered)}%`}
              width={`${Math.max(0, at(wanted) - at(offered))}%`}
              height="36"
              className={styles.extra}
            />
          ) : null}
        </svg>
        <input
          type="range"
          aria-label="Slide to your ask"
          aria-valuetext={
            wanted
              ? moneyInWords({ min: wanted, max: wanted, currency, interval: each })
              : `As offered, ${say(offered)}`
          }
          min={from}
          max={to}
          step={step}
          value={Math.min(to, shown)}
          onChange={(event) => {
            const value = Number(event.target.value);
            setPay(value > offered ? write(value) : '');
          }}
        />
      </div>
      {marks.length > 0 ? (
        <ul className={styles.marks}>
          {marks.map(({ key, name, low, high }) => {
            const start = at(low ?? from);
            const end = at(high ?? to);
            return (
              <li key={key}>
                <span>{name}</span>
                <svg aria-hidden="true" width="100%" height="6">
                  <rect width="100%" height="6" rx="3" className={styles.track} />
                  <rect
                    x={`${start}%`}
                    width={`${Math.max(1.5, end - start)}%`}
                    height="6"
                    rx="3"
                    className={styles.range}
                  />
                </svg>
                <b>{moneyInWords({ min: low, max: high, currency })}</b>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className={styles.pair}>
        <Field
          label={asksFor === 'year' ? 'Fixed pay you want, a year' : 'Rate you want'}
          name="ask"
          {...unit}
          inputMode="decimal"
          autoComplete="off"
          maxLength={16}
          placeholder={write(offered)}
          hint={payReadBack(each, pay, currency)}
          value={pay}
          error={
            isTooLow
              ? Number.isNaN(typed)
                ? inLakh
                  ? 'Enter it in lakh, like 52 or 52.5'
                  : 'Enter a whole number, digits only'
                : (typed ?? 0) > offered
                  ? payProblem(each, typed, currency)
                  : `More than ${say(offered)}, or leave it empty`
              : null
          }
          onChange={(event) => setPay(event.target.value)}
        />
        {asksFor === 'year' ? (
          <Field
            label="Joining bonus you want"
            name="askJoining"
            before={isRupees ? '₹' : currency}
            after={isRupees ? 'lakh' : undefined}
            inputMode="decimal"
            autoComplete="off"
            maxLength={16}
            placeholder={
              offeredJoining ? (isRupees ? lakhOf(offeredJoining) : write(offeredJoining)) : 'None'
            }
            hint={
              wantedJoining === null
                ? isRupees
                  ? 'In lakh, paid once'
                  : 'Paid once'
                : fullAmount(wantedJoining, currency)
            }
            value={joining}
            error={
              joining.trim() !== '' && wantedJoining === null
                ? `More than is offered${isRupees ? ', in lakh' : ''}`
                : null
            }
            onChange={(event) => setJoining(event.target.value)}
          />
        ) : null}
      </div>
    </section>
  );
}

/** The message, written as the ask changes, until they change a word of it themself. */
export function AskMessage({ sent }: { sent?: ReactNode }) {
  const { setup, wanted, wantedJoining } = useAsk();
  const { offerId, asksFor, payFacts, questions, saved, sendsTo, pitchId, isMain } = setup;
  const router = useRouter();
  const formId = useId();
  const { pending, error, run } = useRun();
  const [reasons, setReasons] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const [hasFact, setHasFact] = useState(true);
  const [own, setOwn] = useState<string | null>(saved?.body ?? null);
  const [note, setNote] = useState<string | null>(null);
  // A new draft from the server takes the place of what is here; after sending there is none.
  const [seen, setSeen] = useState(saved?.key ?? null);
  if (seen !== (saved?.key ?? null)) {
    setSeen(saved?.key ?? null);
    setOwn(saved?.body ?? null);
  }

  const asks = {
    fixedYearly: asksFor === 'year' ? wanted : null,
    joiningBonus: asksFor === 'year' ? wantedJoining : null,
    rate: asksFor === 'rate' ? wanted : null,
    reasons,
  };
  const hasAsk = wanted !== null || wantedJoining !== null;
  const chosen = questions.filter((question) => keys.includes(question.key));
  // Posted pay that stops short of the ask does not support it, so it is not brought up.
  const fact = wanted === null ? undefined : payFacts.find((each) => wanted <= each.top);
  const written =
    hasAsk || chosen.length > 0
      ? composeCounter(
          hasAsk ? plainAsk(setup, asks, hasFact && fact ? fact.text : null) : null,
          chosen,
          setup.name,
        ).slice(0, COUNTER_LIMIT)
      : '';
  const text = own ?? written;
  const isEmpty = text.trim() === '';
  const isAi = saved?.isAiDraft === true && own === saved.body;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setNote('Copied. Paste it into your own email or chat.');
    } catch {
      setNote('Could not copy automatically. Select the message and copy it.');
    }
  };
  return (
    <Card data-testid="counter-card" className={styles.message}>
      <header className={styles.head}>
        <h2>Your message</h2>
        <Popover>
          The message is made of set sentences, the figures you ask for, your own reasons and what
          postings state. It never uses the minimum in your preferences. Nothing goes until you send
          it.
        </Popover>
      </header>
      <div className={styles.paper} data-testid="counter-editor" data-empty={isEmpty || undefined}>
        <TextAreaField
          hideLabel
          label="Your message"
          name="message"
          rows={7}
          maxLength={COUNTER_LIMIT}
          value={text}
          placeholder="Slide the bar, or choose a question, and your message writes itself here."
          onChange={(event) => {
            setOwn(event.target.value);
            setNote(null);
          }}
        />
        <p className={styles.state}>
          {isAi
            ? 'Put together by AI from set sentences. Check every figure.'
            : own !== null
              ? 'In your own words now.'
              : isEmpty
                ? ' '
                : 'Written as you slide. Change any word.'}
          {own !== null ? (
            <button type="button" onClick={() => setOwn(null)}>
              {written ? 'Write it from my ask again' : 'Clear it'}
            </button>
          ) : null}
        </p>
      </div>
      <Problem error={error} />
      <div className={styles.actions}>
        {sendsTo === 'thread' && !isEmpty ? (
          <ConfirmButton
            label="Send to the hiring team"
            size="md"
            variant={isMain ? 'primary' : 'outline'}
            question="Send this message as it stands? The hiring team reads it in your thread on Rolish. It does not accept or decline the offer."
            confirmLabel="Yes, send it"
            action={() => sendCounterAction(offerId, text)}
          />
        ) : null}
        {sendsTo === null ? (
          <Button variant="primary" disabled={isEmpty} onClick={copy}>
            <Icon name="copy" size="sm" />
            Copy message
          </Button>
        ) : null}
        {sendsTo === null && pitchId !== null ? (
          <Button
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
          variant="ghost"
          disabled={isEmpty || pending || text === saved?.body}
          onClick={() => run(() => saveCounterAction(offerId, text))}
        >
          Keep for later
        </Button>
      </div>
      <p className={styles.small} role="status" hidden={!note}>
        {note}
      </p>
      <div className={styles.extras}>
        <TextAreaField
          label="Your reasons, in your words"
          name="reasons"
          rows={2}
          maxLength={REASONS_LIMIT}
          value={reasons}
          placeholder="I have led payments teams for six years."
          onChange={(event) => setReasons(event.target.value)}
        />
        {fact ? (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={hasFact}
              onChange={(event) => setHasFact(event.target.checked)}
            />
            <span>Mention what postings state</span>
          </label>
        ) : null}
        <details className={styles.questions}>
          <summary>
            Add a question{keys.length > 0 ? ` (${keys.length} chosen)` : ''}
            <Icon name="down" size="sm" />
          </summary>
          <ul>
            {questions.map((question) => (
              <li key={question.key}>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    aria-describedby={`${formId}${question.key}`}
                    checked={keys.includes(question.key)}
                    onChange={(event) =>
                      setKeys(
                        event.target.checked
                          ? [...keys, question.key]
                          : keys.filter((key) => key !== question.key),
                      )
                    }
                  />
                  <span>{question.text}</span>
                </label>
                <small id={`${formId}${question.key}`}>{question.why}</small>
              </li>
            ))}
          </ul>
        </details>
        {hasAsk ? (
          <Button
            size="sm"
            variant="ghost"
            busy={pending}
            onClick={() =>
              run(() => draftCounterAction(offerId, { ...asks, questions: [...keys] }))
            }
          >
            <Icon name="star" size="sm" />
            Reword it with AI
          </Button>
        ) : null}
      </div>
      <p className={styles.small}>
        A company may say no, or keep the offer as it is. This is not legal or tax advice.
      </p>
      {sent}
    </Card>
  );
}
