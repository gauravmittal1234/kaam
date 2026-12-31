'use client';

import { useRouter } from 'next/navigation';
import { flushSync } from 'react-dom';
import {
  Fragment,
  useId,
  useRef,
  useState,
  useTransition,
  useEffect,
  type FormEvent,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { postRoleAction, updateRoleAction } from '@/app/actions/hiring';
import { CurrencyGap, reach } from '@/components/forms';
import phone from '@/components/ui/phone.module.css';
import {
  ActionBar,
  Button,
  ButtonLink,
  Card,
  Field,
  Icon,
  ProgressStrip,
  SelectField,
  Suggest,
  TagInput,
  TextAreaField,
  useIsPhone,
  useToast,
} from '@/components/ui';
import {
  ENGAGEMENTS,
  PAY_PERIODS_FOR,
  type Engagement,
  type PostedPayPeriod,
} from '@/lib/engagement';
import { useKeptDraft } from '@/lib/kept-draft';
import { HOME_CURRENCY } from '@/lib/currencies';
import { isInLakh, payProblem, payReadBack, PER_PERIOD, readPay, widePay } from '@/lib/pay-figures';
import { lakhOf, moneyInWords } from '@/lib/rupees';
import { currencyAt, MAX_ROLE_PLACES, rolePlacesLike } from '@/modules/roles/role-place';
import type { ApplyMethod, WorkMode } from '../constants';
import {
  readTypedRole,
  startFrom,
  wrongAsTyped,
  type RoleFormValues,
  type TypedRole,
} from '../role-draft';
import { questionProblem } from '../question-rules';
import { checkRole, type RolePlace } from '../role-check';
import { DESCRIPTION_LIMIT, MAX_SKILLS, WORK_MODE_LABEL } from '../types';
import styles from './role-form.module.css';
import { QuestionsEditor } from './QuestionsEditor';
import { RolePreview } from './RolePreview';
import { RoleStartFields } from './RoleStartFields';

/** The choices as they read inside the sentence. */
const KIND_WORDS: Record<Engagement, string> = {
  full_time: 'full time',
  contract: 'on contract',
  project: 'for a one-off project',
};
const PERIOD_WORDS: Record<PostedPayPeriod, string> = {
  year: 'a year',
  month: 'a month',
  day: 'a day',
  project: 'for the whole project',
};

const numberOf = (text: string) => (text.trim() === '' ? null : Number(text));

/** One entry per skill, however many were typed or pasted at once. */
const separate = (skills: string[]): string[] => {
  const seen = new Set<string>();
  return skills
    .flatMap((skill) => skill.split(/[,\n]/))
    .map((skill) => skill.trim())
    .filter((skill) => {
      const key = skill.toLowerCase();
      if (!skill || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/** A gap in the sentence to type in. It is as wide as what is in it. */
function Blank({
  label,
  onChange,
  ...input
}: { label: string; onChange: (value: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange'
>) {
  return (
    <input
      {...input}
      className={styles.blank}
      aria-label={label}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** The one gap that can be long: it wraps, so that the end of a title is never out of sight. */
function LongBlank({
  label,
  value,
  onChange,
  ...input
}: { label: string; value: string; onChange: (value: string) => void } & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onChange' | 'value'
>) {
  return (
    <textarea
      {...input}
      className={styles.blank}
      data-long=""
      aria-label={label}
      autoComplete="off"
      // For browsers that cannot fit a field to its words.
      cols={26}
      rows={Math.max(1, Math.ceil(value.length / 26))}
      value={value}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        // A title is one line of text, however it is shown: Enter does what it does in any field.
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }}
      onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))}
    />
  );
}

/** A gap for a place. It offers the places we know while somebody types. */
function PlaceBlank({
  value,
  onChange,
  label,
  ...input
}: { label: string; value: string; onChange: (value: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'value'
>) {
  return (
    <Suggest value={value} onChange={onChange} find={rolePlacesLike} className={styles.place}>
      {(own) => (
        <input {...input} {...own} className={styles.blank} aria-label={label} maxLength={200} />
      )}
    </Suggest>
  );
}

/** Ways to begin a line of the description. The rest is theirs to write. */
const STARTERS = [
  'In the first six months you will ',
  'You will work with ',
  'You will do well here if ',
];

/** A word in the sentence to choose. */
function Choice<Value extends string>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: string;
  value: Value;
  options: (readonly [Value, string])[];
  onChange: (value: Value) => void;
}) {
  return (
    <select
      className={styles.blank}
      aria-label={label}
      name={name}
      value={value}
      onChange={(event) => onChange(event.target.value as Value)}
    >
      {options.map(([key, words]) => (
        <option key={key} value={key}>
          {words}
        </option>
      ))}
    </select>
  );
}

/** The first question that is not right yet. */
const wrongQuestion = (questions: TypedRole['questions'], place: HTMLElement | null) =>
  place?.querySelectorAll<HTMLElement>('[data-testid="role-question"] textarea')[
    questions.findIndex((question) => questionProblem(question) !== null)
  ] ?? null;

/** The gaps of the sentence. What is wrong with them is said right under it. */
const IN_SENTENCE = [
  'title',
  'contractMonths',
  'location',
  'morePlaces',
  'yearsFrom',
  'yearsTo',
  'payFrom',
  'payTo',
] as const;

/** On a phone a new role is asked for in these parts, one a screen. */
const STEPS: RolePlace[][] = [
  ['title', 'contractMonths'],
  ['location', 'morePlaces', 'yearsFrom', 'yearsTo'],
  ['payFrom', 'payTo'],
  ['description', 'skills'],
  ['applyLink', 'questions'],
];
const PAY_STEP = 2;

/** Post a role, or edit one, with what candidates will see beside it. `roleId` set means edit. */
export function RoleForm({
  roleId,
  initial,
  draft,
  company,
  isListingAsked = false,
  logo,
}: {
  roleId?: number;
  initial?: RoleFormValues;
  /** Keep what is typed in this browser until it is posted: under which name, and for whom. */
  draft?: { name: string; person: number };
  company: { name: string; isReviewed: boolean };
  /** Whether jobs have public pages at all, so that the question makes sense. */
  isListingAsked?: boolean;
  logo?: string | null;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const isPhone = useIsPhone();
  const form = useRef<HTMLFormElement>(null);
  /** The places that stopped the last press. Each says why until it is put right. */
  const [asked, setAsked] = useState<RolePlace[]>([]);
  const [begun] = useState(() => startFrom(initial));
  const [typed, setTyped] = useState(begun);
  /** A range far apart is asked about once. One that is posted already was meant. */
  const [wide, setWide] = useState<'new' | 'asked' | 'meant'>(
    widePay(initial?.payMinInr ?? null, initial?.payMaxInr ?? null) && roleId ? 'meant' : 'new',
  );
  const set = (change: Partial<TypedRole>) => {
    setTyped((now) => {
      const next = { ...now, ...change };
      // Pay is said in the currency of the place, until somebody chooses one or types a figure.
      const isFree =
        !next.isCurrencyChosen &&
        ![next.lakhFrom, next.lakhTo, next.rupeesFrom, next.rupeesTo].some(Boolean);
      if (isFree && 'location' in change) next.payCurrency = currencyAt(next.location);
      return next;
    });
    // What the server said was about the form as it was.
    setError(null);
    if (Object.keys(change).some((key) => /^(lakh|rupees|payPeriod|payCurrency)/.test(key)))
      setWide('new');
  };
  const toast = useToast();
  const kept = useKeptDraft({
    name: draft?.name ?? null,
    person: draft?.person ?? 0,
    value: typed,
    start: begun,
    read: readTypedRole,
    restore: (found) => {
      setTyped(found);
      // What was typed wrong still is: it says so without being asked again.
      setAsked(wrongAsTyped(found));
    },
  });
  const startOver = () => {
    const before = typed;
    setTyped(begun);
    setStep(0);
    setAsked([]);
    setWide('new');
    setError(null);
    kept.clear();
    toast('Started over.', {
      duration: 8000,
      action: { label: 'Undo', onPress: () => setTyped(before) },
    });
  };

  const work = useRef<HTMLElement>(null);
  const starters = STARTERS.filter((starter) => !typed.description.includes(starter.trim()));
  const begin = (starter: string) => {
    const before = typed.description.trimEnd();
    const text = `${before}${before ? '\n\n' : ''}${starter}`;
    // The words and the cursor are in place before the press ends: a letter typed right after it
    // lands in the field, behind them.
    flushSync(() => set({ description: text }));
    const field = work.current?.querySelector('textarea');
    field?.focus();
    field?.setSelectionRange(text.length, text.length);
  };

  const setCurrency = (payCurrency: string) =>
    // A figure typed in one currency is never read in another.
    set({ payCurrency, isCurrencyChosen: true, rupeesFrom: '', rupeesTo: '' });
  const canAddPlace =
    typed.location.trim() !== '' &&
    typed.morePlaces.every((place) => place.trim()) &&
    typed.morePlaces.length < MAX_ROLE_PLACES - 1;
  const addPlace = () => {
    flushSync(() => set({ morePlaces: [...typed.morePlaces, ''] }));
    const fields = form.current?.querySelectorAll<HTMLElement>('[name="morePlaces"]');
    fields?.item(fields.length - 1).focus();
  };
  const setPlace = (at: number, place: string) =>
    set({ morePlaces: typed.morePlaces.map((one, index) => (index === at ? place : one)) });

  const { engagement, payPeriod, applyMethod, payCurrency } = typed;
  const inYears = isInLakh(payPeriod, payCurrency);
  const inWords = (amount: number) =>
    moneyInWords({ min: amount, max: amount, currency: payCurrency });
  const [payFromKey, payToKey] = inYears
    ? (['lakhFrom', 'lakhTo'] as const)
    : (['rupeesFrom', 'rupeesTo'] as const);
  const payMinInr = readPay(payPeriod, typed[payFromKey], payCurrency);
  const payMaxInr = readPay(payPeriod, typed[payToKey], payCurrency);

  // The figures in full, so that a wrong one shows.
  const payText = ([payFromKey, payToKey] as const)
    .filter((key, index) => ([payMinInr, payMaxInr][index] ?? 0) > 0 && typed[key])
    .map((key) => payReadBack(payPeriod, typed[key], payCurrency))
    .join(' to ');

  const range = widePay(payMinInr, payMaxInr);
  const isWideAsked = wide === 'asked' && range !== null;
  const wideBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isWideAsked) return;
    wideBox.current?.querySelector('button')?.focus({ preventScroll: true });
    wideBox.current?.scrollIntoView({ block: 'center' });
  }, [isWideAsked]);

  const problemsWith = (skills: string[]) =>
    checkRole({ ...typed, skills, payFrom: typed[payFromKey], payTo: typed[payToKey] });
  const now = problemsWith(typed.skills);
  const wrong = Object.fromEntries(
    asked.flatMap((place) => (now[place] ? [[place, now[place]]] : [])),
  ) as typeof now;

  /** A figure that cannot be right is said as soon as the field is left, not on posting. */
  const checkFigures = () => {
    const figures = { yearsFrom: typed.yearsFrom, yearsTo: typed.yearsTo };
    const pay = { payFrom: typed[payFromKey], payTo: typed[payToKey] };
    const typedNow = Object.entries({ ...figures, ...pay }).filter(([, text]) => text.trim());
    const isWrong = typedNow.map(([place]) => place as RolePlace).filter((place) => now[place]);
    if (isWrong.some((place) => !asked.includes(place))) {
      setAsked([...new Set([...asked, ...isWrong])]);
    }
  };

  /** On a phone: to a part of the form, read from its top. */
  const goTo = (next: number) => {
    flushSync(() => setStep(next));
    window.scrollTo({ top: 0 });
    form.current?.querySelector<HTMLElement>('[data-now] h2')?.focus({ preventScroll: true });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A skill that was typed and not added yet counts too.
    const unfinished = String(new FormData(event.currentTarget).get('add-skill') ?? '');
    const skills = separate([...typed.skills, unfinished]);
    // Before the last part, only this one has to be right.
    const isPart = !roleId && step < STEPS.length - 1 && isPhone;
    const all = Object.entries(problemsWith(skills));
    const found = Object.fromEntries(
      isPart ? all.filter(([place]) => STEPS[step]?.includes(place as RolePlace)) : all,
    ) as typeof now;
    setError(null);
    // A skill left in its field is one of them now, so that the count on the screen is right.
    if (found.skills) set({ skills });
    setAsked(Object.keys(found) as RolePlace[]);
    const [first] = Object.keys(found);
    if (first) {
      const part = STEPS.findIndex((places) => places.includes(first as RolePlace));
      if (!roleId && part !== step) flushSync(() => setStep(part));
      const place = document.getElementById(`${id}-${first}`);
      const field = 'input, textarea';
      const wrongIn = first === 'questions' ? wrongQuestion(typed.questions, place) : null;
      const target = place?.matches(field) ? place : place?.querySelector<HTMLElement>(field);
      (wrongIn ?? target)?.focus({ preventScroll: true });
      // In the middle, clear of the bars at the top and the bottom.
      (wrongIn ?? place)?.scrollIntoView({ block: 'center' });
      return;
    }
    if (range && wide !== 'meant' && !(isPart && step < PAY_STEP)) {
      if (step !== PAY_STEP) flushSync(() => setStep(PAY_STEP));
      setWide('asked');
      return;
    }
    if (isPart) return goTo(step + 1);
    const input = {
      title: typed.title,
      workMode: typed.workMode,
      location: typed.location,
      morePlaces: typed.morePlaces.filter((place) => place.trim()),
      description: typed.description,
      skills,
      experienceMinYears: numberOf(typed.yearsFrom),
      experienceMaxYears: numberOf(typed.yearsTo),
      engagement,
      contractMonths: engagement === 'contract' ? numberOf(typed.contractMonths) : null,
      payPeriod,
      payCurrency,
      payMinInr,
      payMaxInr,
      isWidePayMeant: wide === 'meant',
      applyMethod,
      applyLink: applyMethod === 'link' ? typed.applyLink : null,
      // Not asked: nothing is said about it.
      ...(isListingAsked ? { mayBeListed: typed.mayBeListed } : {}),
      questions: applyMethod === 'kaam' ? typed.questions : [],
    };
    start(async () => {
      if (roleId) {
        const result = await reach(() => updateRoleAction(roleId, input));
        if (!result.ok) return setError(result.error);
        kept.clear();
        router.push(`/hiring/roles/${roleId}`);
      } else {
        const result = await reach(() => postRoleAction(input));
        if (!result.ok) return setError(result.error);
        kept.clear();
        router.push(`/hiring/roles/${result.roleId}?posted=1`);
      }
      router.refresh();
    });
  };

  const part = (at: number) => ({ 'data-step': at, 'data-now': at === step ? '' : undefined });
  /** Each reason once, under the first place it is about. Two places can share one. */
  const reasonAt = new Map<string, RolePlace>();
  for (const place of IN_SENTENCE) {
    const reason = wrong[place];
    if (reason && !reasonAt.has(reason)) reasonAt.set(reason, place);
  }
  const problems = [...reasonAt];
  const describe = (place: RolePlace) => {
    const reason = wrong[place];
    return reason
      ? { 'aria-invalid': true, 'aria-describedby': `${id}-wrong-${reasonAt.get(reason) ?? place}` }
      : { 'aria-describedby': undefined };
  };

  /** The figures in words, and the question about a range far apart. */
  const aboutPay = (
    <>
      {payText ? <p>Pay reads as {payText}.</p> : null}
      {payText && payCurrency !== HOME_CURRENCY ? (
        <p>It is not compared with what people ask for in rupees. They see it as you type it.</p>
      ) : null}
      {isWideAsked ? (
        <div ref={wideBox} className={styles.wide} role="group" aria-labelledby={`${id}-wide`}>
          <p id={`${id}-wide`}>
            The top is {range.times} times the bottom.{' '}
            {range.likely
              ? `Did you mean ${inWords(payMinInr ?? 0)} to ${inWords(range.likely)} ${PER_PERIOD[payPeriod]}?`
              : 'Did you mean a range this wide?'}
          </p>
          <div>
            <Button
              size="sm"
              onClick={() => {
                const { likely } = range;
                if (likely) set({ [payToKey]: inYears ? lakhOf(likely) : String(likely) });
                else {
                  setWide('new');
                  document.getElementById(`${id}-payTo`)?.focus();
                }
              }}
            >
              {range.likely ? `Yes, up to ${inWords(range.likely)}` : 'Change it'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWide('meant')}>
              No, I mean {inWords(payMinInr ?? 0)} to {inWords(payMaxInr ?? 0)}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );

  return (
    <form
      ref={form}
      className={styles.form}
      data-steps={roleId ? undefined : ''}
      onSubmit={submit}
      onBlur={checkFigures}
      noValidate
      data-testid="role-form"
    >
      {roleId ? null : (
        <div className={phone.phone}>
          <ProgressStrip
            label={`Part ${step + 1} of ${STEPS.length}`}
            value={step + 1}
            of={STEPS.length}
          />
        </div>
      )}
      <Card className={styles.fields}>
        {kept.isFound ? (
          <p className={styles.found} role="status">
            <Icon name="file" size="sm" />
            <span>
              {roleId
                ? 'Your changes from before. Not saved yet.'
                : 'This is the draft you left here.'}
            </span>
            <Button size="sm" variant="ghost" onClick={startOver}>
              Start over
            </Button>
          </p>
        ) : null}
        {isPhone ? (
          <RoleStartFields
            {...{ id, typed, set, setPlace, setCurrency, wrong, payFromKey, payToKey, part }}
            addPlace={canAddPlace ? addPlace : null}
          >
            {aboutPay}
            <p>It may stay empty. What you fill in is shown to candidates.</p>
          </RoleStartFields>
        ) : (
          <section aria-labelledby={`${id}-need`} data-sentence>
            <h2 id={`${id}-need`} tabIndex={-1} className="visually-hidden">
              The role in a sentence
            </h2>
            <div className={styles.sentence}>
              <span>We need a</span>{' '}
              <LongBlank
                id={`${id}-title`}
                label="Role title"
                name="title"
                value={typed.title}
                onChange={(title) => set({ title })}
                placeholder="job title"
                maxLength={200}
                aria-required
                {...describe('title')}
              />{' '}
              <span className={engagement === 'contract' ? undefined : styles.kept}>
                <Choice
                  label="Kind of work"
                  name="engagement"
                  value={engagement}
                  options={ENGAGEMENTS.map((kind) => [kind, KIND_WORDS[kind]])}
                  onChange={(next) => {
                    // A salary is not a day rate: each kind of work has its own ways to quote pay.
                    set({
                      engagement: next,
                      payPeriod: PAY_PERIODS_FOR[next][0] as PostedPayPeriod,
                    });
                  }}
                />
                {engagement === 'contract' ? null : ','}
              </span>
              {engagement === 'contract' ? (
                <>
                  {' '}
                  <span>for</span>{' '}
                  <Blank
                    id={`${id}-contractMonths`}
                    label="Length of the contract (months)"
                    name="contractMonths"
                    inputMode="numeric"
                    data-figure=""
                    size={3}
                    maxLength={3}
                    value={typed.contractMonths}
                    onChange={(contractMonths) => set({ contractMonths })}
                    placeholder="how many"
                    aria-required
                    {...describe('contractMonths')}
                  />{' '}
                  <span>months,</span>
                </>
              ) : null}{' '}
              <Choice
                label="Where the work happens"
                name="workMode"
                value={typed.workMode}
                options={(Object.keys(WORK_MODE_LABEL) as WorkMode[]).map((mode) => [
                  mode,
                  WORK_MODE_LABEL[mode].toLowerCase(),
                ])}
                onChange={(workMode) => set({ workMode })}
              />{' '}
              <span>in</span>{' '}
              <PlaceBlank
                id={`${id}-location`}
                label="Location"
                name="location"
                size={typed.workMode === 'remote' ? 6 : 10}
                value={typed.location}
                onChange={(location) => set({ location })}
                placeholder={typed.workMode === 'remote' ? 'country' : 'city'}
                aria-required
                {...describe('location')}
              />
              <span id={`${id}-morePlaces`}>
                {typed.morePlaces.map((place, index) => (
                  <Fragment key={index}>
                    {' '}
                    <span>or</span>{' '}
                    <PlaceBlank
                      label={`Place ${index + 2}`}
                      name="morePlaces"
                      size={typed.workMode === 'remote' ? 6 : 10}
                      value={place}
                      onChange={(next) => setPlace(index, next)}
                      placeholder={typed.workMode === 'remote' ? 'country' : 'city'}
                      {...describe('morePlaces')}
                    />
                  </Fragment>
                ))}
              </span>{' '}
              {canAddPlace ? (
                <Button size="sm" variant="ghost" onClick={addPlace} aria-label="Add another place">
                  <Icon name="plus" size="sm" />
                  place
                </Button>
              ) : null}
              <span>, with</span>{' '}
              <Blank
                id={`${id}-yearsFrom`}
                label="Experience from"
                name="experienceMinYears"
                inputMode="numeric"
                data-figure=""
                size={3}
                maxLength={3}
                value={typed.yearsFrom}
                onChange={(yearsFrom) => set({ yearsFrom })}
                placeholder="min"
                {...describe('yearsFrom')}
              />{' '}
              <span>to</span>{' '}
              <Blank
                id={`${id}-yearsTo`}
                label="Experience to"
                name="experienceMaxYears"
                inputMode="numeric"
                data-figure=""
                size={3}
                maxLength={3}
                value={typed.yearsTo}
                onChange={(yearsTo) => set({ yearsTo })}
                placeholder="max"
                {...describe('yearsTo')}
              />{' '}
              <span>years behind them. We can pay</span>{' '}
              <span className={styles.kept}>
                <CurrencyGap
                  name="payCurrency"
                  value={payCurrency}
                  onChange={setCurrency}
                  className={styles.place}
                >
                  {(own) => (
                    <input
                      {...own}
                      className={styles.blank}
                      aria-label="Currency"
                      size={3}
                      maxLength={60}
                      onFocus={(event) => event.target.select()}
                    />
                  )}
                </CurrencyGap>{' '}
                <Blank
                  id={`${id}-payFrom`}
                  label="Pay from"
                  name="payFrom"
                  size={inYears ? 4 : 7}
                  inputMode={inYears ? 'decimal' : 'numeric'}
                  maxLength={20}
                  value={typed[payFromKey]}
                  onChange={(value) => set({ [payFromKey]: value })}
                  placeholder="min"
                  {...describe('payFrom')}
                />
              </span>{' '}
              <span>to</span>{' '}
              <span className={styles.kept}>
                <Blank
                  id={`${id}-payTo`}
                  label="Pay to"
                  name="payTo"
                  size={inYears ? 4 : 7}
                  inputMode={inYears ? 'decimal' : 'numeric'}
                  maxLength={20}
                  value={typed[payToKey]}
                  onChange={(value) => set({ [payToKey]: value })}
                  placeholder="max"
                  {...describe('payTo')}
                />
              </span>{' '}
              <Choice
                label="Pay is for"
                name="payPeriod"
                value={payPeriod}
                options={PAY_PERIODS_FOR[engagement].map((period) => [
                  period as PostedPayPeriod,
                  `${isInLakh(period as PostedPayPeriod, payCurrency) ? 'lakh ' : ''}${
                    PERIOD_WORDS[period as PostedPayPeriod]
                  }`,
                ])}
                onChange={(next) => set({ payPeriod: next })}
              />
              <span>.</span>
            </div>
            <div className={styles.under}>
              <div role="alert" hidden={problems.length === 0}>
                <ul>
                  {problems.map(([problem, place]) => (
                    <li key={problem} id={`${id}-wrong-${place}`}>
                      {problem}
                    </li>
                  ))}
                </ul>
              </div>
              {aboutPay}
              <p>Years and pay may stay empty. Pay you fill in is shown to candidates.</p>
            </div>
          </section>
        )}
        <section ref={work} aria-labelledby={`${id}-who`} {...part(3)}>
          <h2 id={`${id}-who`} tabIndex={-1}>
            The work itself
          </h2>
          {starters.length > 0 ? (
            <div className={styles.starters} role="group" aria-label="Start a line with">
              {starters.map((starter) => (
                <button key={starter} type="button" onClick={() => begin(starter)}>
                  <Icon name="plus" size="sm" />
                  {starter.trim()}…
                </button>
              ))}
            </div>
          ) : null}
          <TextAreaField
            id={`${id}-description`}
            label="Description"
            name="description"
            value={typed.description}
            onChange={(event) => set({ description: event.target.value })}
            rows={8}
            maxLength={DESCRIPTION_LIMIT}
            aria-required
            error={wrong.description}
            placeholder="What will they make better in the first six months?"
            hint={<span className={phone.wide}>Candidates see it exactly as typed.</span>}
          />
          <div id={`${id}-skills`}>
            <TagInput
              label="Skills"
              noun="skill"
              values={typed.skills}
              onChange={(values) => set({ skills: separate(values) })}
              max={MAX_SKILLS}
              placeholder="For example, SQL"
              hint={`Up to ${MAX_SKILLS}. Press Enter after each.`}
              error={wrong.skills}
            />
          </div>
        </section>
        <section aria-labelledby={`${id}-apply`} {...part(4)}>
          <h2 id={`${id}-apply`} tabIndex={-1}>
            Applying
          </h2>
          <div className={styles.pair}>
            <SelectField
              label="How candidates apply"
              name="applyMethod"
              value={applyMethod}
              onChange={(event) => set({ applyMethod: event.target.value as ApplyMethod })}
            >
              <option value="kaam">Apply through Rolish</option>
              <option value="link">Our own apply link</option>
            </SelectField>
            {applyMethod === 'link' ? (
              <Field
                id={`${id}-applyLink`}
                label="Apply link"
                name="applyLink"
                type="url"
                value={typed.applyLink}
                onChange={(event) => set({ applyLink: event.target.value })}
                maxLength={1000}
                aria-required
                error={wrong.applyLink}
                hint="Must start with https://"
              />
            ) : null}
          </div>
          {applyMethod === 'kaam' ? (
            <div id={`${id}-questions`}>
              <QuestionsEditor
                questions={typed.questions}
                onChange={(questions) => set({ questions })}
                isAsked={asked.includes('questions')}
              />
            </div>
          ) : null}
          {isListingAsked ? (
            <label className={styles.listing}>
              <input
                type="checkbox"
                name="mayBeListed"
                checked={typed.mayBeListed}
                aria-describedby={`${id}-listing`}
                onChange={(event) => set({ mayBeListed: event.target.checked })}
              />
              <span>
                <strong>Let Google list this job</strong>
                <span id={`${id}-listing`}>
                  It gets a public page on rolish.in that anyone can read and Google can show in job
                  search, with your company&rsquo;s name and what you wrote here. The page goes when
                  you close the role, untick this, or have not saved the role for 60 days.
                  {company.isReviewed ? '' : ' It starts once we have checked your company.'}
                </span>
              </span>
            </label>
          ) : null}
        </section>
      </Card>
      <div {...part(4)} className={styles.previewPart}>
        <RolePreview
          typed={typed}
          pay={{
            currency: payCurrency,
            min: payProblem(payPeriod, payMinInr, payCurrency) ? null : payMinInr,
            max: payProblem(payPeriod, payMaxInr, payCurrency) ? null : payMaxInr,
            interval: payPeriod,
          }}
          company={company}
          logo={logo}
          isNew={!roleId}
        />
      </div>
      {kept.isKept ? (
        <p className={styles.draft}>
          <span>
            {roleId ? 'Not saved yet. Kept in this browser' : 'Draft kept in this browser'}
          </span>
          {kept.isFound ? null : (
            <Button size="sm" variant="ghost" onClick={startOver}>
              Start over
            </Button>
          )}
        </p>
      ) : null}
      <ActionBar
        note={
          error ? (
            <p className={styles.failed} role="alert">
              {error}
            </p>
          ) : null
        }
      >
        <Button type="submit" variant="primary" busy={pending}>
          {roleId ? (
            'Save changes'
          ) : step === STEPS.length - 1 ? (
            'Post role'
          ) : (
            <>
              <span className={phone.wide}>Post role</span>
              <span className={phone.phone}>Next</span>
            </>
          )}
        </Button>
        {step > 0 ? (
          <Button variant="ghost" className={phone.phone} onClick={() => goTo(step - 1)}>
            Back
          </Button>
        ) : null}
        <ButtonLink
          href={roleId ? `/hiring/roles/${roleId}` : '/hiring/roles'}
          variant="ghost"
          className={roleId ? undefined : phone.wide}
        >
          Cancel
        </ButtonLink>
      </ActionBar>
    </form>
  );
}
