'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { savePreferencesAction } from '@/app/actions/profile';
import { flushSync } from 'react-dom';
import { reach } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  Field,
  Icon,
  SelectField,
  StepView,
  TagInput,
  useToast,
  type IconName,
} from '@/components/ui';
import { SettingsFrame } from '@/modules/accounts/components';
import { ENGAGEMENT_LABEL, ENGAGEMENTS, type Engagement } from '@/lib/engagement';
import {
  COMPANY_SIZE_BANDS,
  FUNDING_STAGES,
  INDUSTRIES,
  LIMITS,
  NOTICE_PERIOD_DAYS,
  type OwnPay,
  type Preferences,
  type PreferencesInput,
} from '../types';
import { SetupStep } from './SetupStep';
import { JobsThatFit, type FitCount } from './JobsThatFit';
import styles from './preferences.module.css';

/** Most people want their present kind of role, where they are. Offered, never filled in. */
export interface FromProfile {
  roles: string[];
  /** Whether the first of them is a job they held, and not only a headline. */
  hasJob: boolean;
  city: string | null;
}

const CITY_SUGGESTIONS = [
  'Bengaluru',
  'Mumbai',
  'Delhi NCR',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Ahmedabad',
];

const RUPEES_PER_LAKH = 100_000;
const toLakhs = (rupees: number | null) =>
  rupees === null ? '' : String(Math.round((rupees / RUPEES_PER_LAKH) * 100) / 100);
/** "32" or "32.5" lakhs to whole rupees; null when empty; 'bad' when not a number. */
function toRupees(lakhs: string): number | null | 'bad' {
  const trimmed = lakhs.trim();
  if (trimmed === '') return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(trimmed)) return 'bad';
  return Math.round(Number(trimmed) * RUPEES_PER_LAKH);
}

/** What was typed, read back in full, so that a wrong figure shows. */
function readBack(lakhs: string): string {
  const rupees = toRupees(lakhs);
  return typeof rupees === 'number'
    ? `₹${rupees.toLocaleString('en-IN')} a year`
    : 'In ₹ lakh a year, for example 32';
}

function Toggles<T extends string>({
  label,
  options,
  names,
  chosen,
  onChange,
  suffix,
}: {
  label: string;
  options: readonly T[];
  /** What to show for each option, when it is not the option itself. */
  names?: Record<T, string>;
  chosen: T[];
  onChange: (next: T[]) => void;
  suffix?: string;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className={styles.groupLabel}>{label}</span>
      <div className={styles.toggles}>
        {options.map((option) => {
          const on = chosen.includes(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(on ? chosen.filter((it) => it !== option) : [...chosen, option])
              }
            >
              {names ? names[option] : option}
              {suffix ? <span className="visually-hidden"> {suffix}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What stopped a save, at the group or field it is about, in the order of the page. */
type Place = 'roles' | 'places' | 'minimum' | 'current';
type Wrong = Partial<Record<Place, string>>;
const NOT_A_NUMBER = 'Enter pay in lakhs a year as a number, like 32 or 32.5.';

export interface PreferencesFormProps {
  initial: Preferences;
  /** The candidate's own figures. Sent only to the candidate's own screen. */
  pay: OwnPay;
  /** The last step of setting up. */
  firstRun: boolean;
  /** There is a profile to match with, so saving leads to the jobs it finds. */
  hasProfile: boolean;
  fromProfile?: FromProfile;
  /** The jobs that fit what is saved now. Null: nothing has been counted. */
  fit?: FitCount | null;
  /** The candidate's mailbox, a part of the settings. Not on the first run. */
  mailbox?: ReactNode;
  isMailboxFirst?: boolean;
  /** The emails Rolish sends and writes: cards that each save by themselves. Not on the first run. */
  emails?: ReactNode;
}

const STEPS = [
  { title: 'Which roles do you want?', help: 'We look for these titles and close ones.' },
  { title: 'Where do you want to work?', help: undefined },
  {
    title: 'What is the least pay you would accept?',
    help: 'Jobs that pay less are left out. You can add it later.',
  },
  { title: 'Anything else that matters?', help: 'All of it is optional.' },
] as const;
/** The step each answer is asked in. */
const STEP_OF: Record<Place, number> = { roles: 0, places: 1, minimum: 2, current: 2 };

const PARTS = ['roles', 'places', 'pay', 'companies'] as const;
type PartName = (typeof PARTS)[number];
const PART_OF: Record<Place, PartName> = {
  roles: 'roles',
  places: 'places',
  minimum: 'pay',
  current: 'pay',
};

const PART_ICON: Record<PartName, IconName> = {
  roles: 'briefcase',
  places: 'pin',
  pay: 'rupee',
  companies: 'people',
};

const SECTIONS = [
  { href: '#roles', label: 'Roles' },
  { href: '#places', label: 'Places' },
  { href: '#pay', label: 'Pay' },
  { href: '#companies', label: 'Companies' },
  { href: '#emails', label: 'Morning email' },
  { href: '#email-rules', label: 'Email rules' },
  { href: '#mailbox', label: 'Mailbox' },
];
/** Where the slider ends, in lakhs. A larger figure is typed. */
const SLIDER_END = 100;

export function PreferencesForm({
  initial,
  pay,
  firstRun,
  hasProfile,
  fromProfile = { roles: [], hasJob: false, city: null },
  fit = null,
  mailbox,
  isMailboxFirst = false,
  emails,
}: PreferencesFormProps) {
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const [pending, start] = useTransition();
  const [wrong, setWrong] = useState<Wrong>({});
  const [error, setError] = useState<string | null>(null);

  const [roleTitles, setRoleTitles] = useState(
    // The first time, the title of their job now is a start they can take away.
    firstRun && initial.roleTitles.length === 0
      ? fromProfile.roles.slice(0, fromProfile.hasJob ? 1 : 0)
      : initial.roleTitles,
  );
  const [locations, setLocations] = useState(
    firstRun && initial.locations.length === 0 && fromProfile.city
      ? [fromProfile.city]
      : initial.locations,
  );
  const [isOpenToRemote, setRemote] = useState(initial.isOpenToRemote);
  const [industries, setIndustries] = useState(
    initial.industries as PreferencesInput['industries'],
  );
  const [fundingStages, setStages] = useState(
    initial.fundingStages as PreferencesInput['fundingStages'],
  );
  const [companySizes, setSizes] = useState(
    initial.companySizes as PreferencesInput['companySizes'],
  );
  const [engagements, setEngagements] = useState(initial.engagements as Engagement[]);
  const [notice, setNotice] = useState(
    initial.noticePeriodDays === null ? '' : String(initial.noticePeriodDays),
  );
  const [minimumPay, setMinimumPay] = useState(toLakhs(pay.minimumPayInr));
  const [currentPay, setCurrentPay] = useState(toLakhs(pay.currentPayInr));

  const [step, setStep] = useState(0);
  const answers = JSON.stringify([
    roleTitles,
    locations,
    isOpenToRemote,
    industries,
    fundingStages,
    companySizes,
    engagements,
    notice,
    minimumPay,
    currentPay,
  ]);
  const [saved, setSaved] = useState(answers);
  const isEdited = answers !== saved;
  // What is filled in is one line each; the first time, every part is open.
  const [opened, setOpened] = useState<readonly PartName[]>(initial.isSaved ? [] : PARTS);
  const toggle = (part: PartName) =>
    setOpened(opened.includes(part) ? opened.filter((it) => it !== part) : [...opened, part]);
  // A link to a part, from the side of the page or from elsewhere, opens it.
  useEffect(() => {
    const look = () => {
      const part = PARTS.find((it) => `#${it}` === window.location.hash);
      if (part) setOpened((now) => [...new Set([...now, part])]);
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);

  function check() {
    const minimum = toRupees(minimumPay);
    const current = toRupees(currentPay);
    const found: Wrong = {};
    if (roleTitles.length === 0) found.roles = 'Add at least one role you want.';
    if (locations.length === 0 && !isOpenToRemote) found.places = 'Add a city, or choose remote.';
    if (minimum === 'bad') found.minimum = NOT_A_NUMBER;
    if (current === 'bad') found.current = NOT_A_NUMBER;
    return { minimum, current, found };
  }

  function goToWrong(name: string | undefined) {
    const place = document.getElementById(`${id}-${name}`);
    (place?.matches('input') ? place : place?.querySelector('input'))?.focus({
      preventScroll: true,
    });
    place?.scrollIntoView({ block: 'center' });
  }

  /** On the first run: on to the next question, once this one is answered. */
  function next() {
    const here = Object.entries(check().found).filter(
      ([place]) => STEP_OF[place as Place] === step,
    );
    setWrong(Object.fromEntries(here));
    if (here.length > 0) {
      goToWrong(here[0]![0]);
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else submit();
  }

  /** Roles and places are enough for a first list of jobs. Nothing is put in place of the pay. */
  function skipPay() {
    setMinimumPay('');
    setCurrentPay('');
    setWrong({});
    save({ minimumPayInr: null, currentPayInr: null }, 'Saved. Add your least pay any time.');
  }

  function submit() {
    const { minimum, current, found } = check();
    setError(null);
    setWrong(found);
    if (minimum === 'bad' || current === 'bad' || Object.keys(found).length) {
      // The first message may be far from the button that was pressed.
      const [first] = Object.keys(found);
      const closed = Object.keys(found).map((place) => PART_OF[place as Place]);
      flushSync(() => setOpened([...new Set([...opened, ...closed])]));
      goToWrong(first);
      return;
    }
    save({ minimumPayInr: minimum, currentPayInr: current }, 'Preferences saved.');
  }

  function save(ownPay: OwnPay, done: string) {
    const input: PreferencesInput = {
      roleTitles,
      locations,
      isOpenToRemote,
      industries,
      fundingStages,
      companySizes,
      engagements,
      noticePeriodDays: notice === '' ? null : Number(notice),
      ...ownPay,
    };
    setError(null);
    start(async () => {
      const result = await reach(() => savePreferencesAction(input));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(answers);
      setOpened([]);
      toast(done);
      if (hasProfile) router.push('/matches');
      router.refresh();
    });
  }

  const { city } = fromProfile;
  const cities = city
    ? [city, ...CITY_SUGGESTIONS.filter((name) => name.toLowerCase() !== city.toLowerCase())]
    : CITY_SUGGESTIONS;
  const toFix = Object.keys(wrong).length;

  const roles = (
    <div id={`${id}-roles`}>
      <TagInput
        label="Roles you want"
        noun="role"
        values={roleTitles}
        onChange={setRoleTitles}
        max={LIMITS.preferenceValues}
        placeholder="For example, Product Manager"
        suggestions={fromProfile.roles}
        hint={`Up to ${LIMITS.preferenceValues} job titles. Press Enter after each.`}
        error={wrong.roles}
      />
    </div>
  );
  const kinds = (
    <Toggles
      label="Kind of work"
      options={ENGAGEMENTS}
      names={ENGAGEMENT_LABEL}
      chosen={engagements}
      onChange={setEngagements}
    />
  );
  const noticePeriod = (
    <SelectField
      className={styles.half}
      label="Notice period"
      name="noticePeriodDays"
      value={notice}
      onChange={(event) => setNotice(event.target.value)}
    >
      <option value="">Not said</option>
      {NOTICE_PERIOD_DAYS.map((days) => (
        <option key={days} value={days}>
          {days === 0 ? 'Can join immediately' : `${days} days`}
        </option>
      ))}
    </SelectField>
  );
  const places = (
    <>
      <div id={`${id}-places`}>
        <TagInput
          label={firstRun ? 'Cities' : 'Where'}
          noun="location"
          values={locations}
          onChange={setLocations}
          max={LIMITS.preferenceValues}
          placeholder="Type a city"
          suggestions={cities}
          error={wrong.places}
        />
      </div>
      <label className={styles.remote}>
        <Icon name="home" />
        <span>Open to remote roles</span>
        <input
          type="checkbox"
          checked={isOpenToRemote}
          onChange={(event) => setRemote(event.target.checked)}
        />
        <i aria-hidden="true" />
      </label>
    </>
  );
  const typedMinimum = Number(minimumPay);
  const payFields = (
    <>
      <div className={styles.pay}>
        <div className={styles.minimum}>
          <Field
            id={`${id}-minimum`}
            label="Minimum fixed pay you would accept"
            before="₹"
            after="lakh a year"
            name="minimumPayLakhs"
            value={minimumPay}
            onChange={(event) => setMinimumPay(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            hint={readBack(minimumPay)}
            error={wrong.minimum}
          />
          <input
            type="range"
            aria-label="Minimum pay, by sliding"
            aria-valuetext={readBack(minimumPay)}
            min={0}
            max={SLIDER_END}
            step={1}
            value={Number.isFinite(typedMinimum) ? Math.min(typedMinimum, SLIDER_END) : 0}
            onChange={(event) => setMinimumPay(event.target.value)}
          />
          <p className={styles.ends} aria-hidden="true">
            <span>₹0</span>
            <span>₹50 lakh</span>
            <span>₹1 crore</span>
          </p>
        </div>
        <Field
          id={`${id}-current`}
          label="Current fixed pay (optional)"
          before="₹"
          after="lakh a year"
          name="currentPayLakhs"
          value={currentPay}
          onChange={(event) => setCurrentPay(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          hint={readBack(currentPay)}
          error={wrong.current}
        />
      </div>
      <p className={styles.private}>
        <Icon name="lock" size="sm" />
        <span>
          <b>Hiring teams never see these numbers.</b> They only filter what you are shown. A
          contract or project rate is never compared with them.
        </span>
      </p>
    </>
  );
  const companies = (
    <>
      <Toggles
        label="Industries"
        options={INDUSTRIES}
        chosen={industries}
        onChange={setIndustries}
      />
      <Toggles
        label="Company stage"
        options={FUNDING_STAGES}
        chosen={fundingStages}
        onChange={setStages}
      />
      <Toggles
        label="Company size"
        options={COMPANY_SIZE_BANDS}
        chosen={companySizes}
        onChange={setSizes}
        suffix="people"
      />
    </>
  );
  const problem = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

  if (firstRun) {
    const { title, help } = STEPS[step]!;
    const isLast = step === STEPS.length - 1;
    return (
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {isMailboxFirst ? <div className={styles.above}>{mailbox}</div> : null}
        <StepView
          step={step + 1}
          of={STEPS.length}
          progress={<SetupStep step="wants" part={(step + 1) / STEPS.length} />}
          title={title}
          help={help}
          back={
            step > 0 ? (
              <Button variant="ghost" disabled={pending} onClick={() => setStep(step - 1)}>
                Back
              </Button>
            ) : null
          }
          next={
            <>
              {step === STEP_OF.minimum ? (
                <Button variant="ghost" disabled={pending} onClick={skipPay}>
                  Skip for now
                </Button>
              ) : null}
              <Button type="submit" variant="primary" busy={pending}>
                {isLast ? 'See my jobs' : 'Next'}
              </Button>
            </>
          }
        >
          <HeadingFocus at={step} />
          {step === 0 ? roles : null}
          {step === 1 ? places : null}
          {step === 2 ? payFields : null}
          {step === 2 ? problem : null}
          {isLast ? (
            <>
              {kinds}
              {noticePeriod}
              <details className={styles.more}>
                <summary>
                  Narrow by company
                  <Icon name="down" size="sm" />
                </summary>
                <div>{companies}</div>
              </details>
              {problem}
            </>
          ) : null}
          {step > 0 ? (
            <SoFar
              answers={[
                { icon: 'briefcase' as const, name: 'Roles', says: roleTitles.join(', ') },
                {
                  icon: 'pin' as const,
                  name: 'Places',
                  says: [...locations, ...(isOpenToRemote ? ['Remote'] : [])].join(', '),
                },
                {
                  icon: 'rupee' as const,
                  name: 'Least pay',
                  says: minimumPay.trim() ? `₹${minimumPay.trim()} lakh a year` : 'Not said',
                },
              ].slice(0, step)}
              onChange={setStep}
              isBusy={pending}
            />
          ) : null}
        </StepView>
      </form>
    );
  }

  return (
    <SettingsFrame
      current="/preferences"
      title="What you want"
      subtitle="This decides which jobs you are shown."
      sections={SECTIONS}
      aside={fit ? <JobsThatFit fit={fit} isEdited={isEdited} /> : null}
    >
      {isMailboxFirst ? mailbox : null}
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Card className={styles.parts}>
          <Part
            id="roles"
            title="Roles"
            says={[
              roleTitles.join(', ') || 'No role yet',
              engagements.map((it) => ENGAGEMENT_LABEL[it]).join(', '),
              notice === '' ? '' : `${notice === '0' ? 'No' : `${notice} days’`} notice`,
            ]}
            isOpen={opened.includes('roles')}
            onToggle={() => toggle('roles')}
          >
            {roles}
            <div className={styles.pair}>
              {kinds}
              {noticePeriod}
            </div>
          </Part>
          <Part
            id="places"
            title="Places"
            says={[
              [...locations, ...(isOpenToRemote ? ['Remote'] : [])].join(', ') || 'No place yet',
            ]}
            isOpen={opened.includes('places')}
            onToggle={() => toggle('places')}
          >
            {places}
          </Part>
          <Part
            id="pay"
            title="Pay"
            says={[
              typeof toRupees(minimumPay) === 'number'
                ? `At least ₹${minimumPay.trim()} lakh a year`
                : 'No minimum: every pay is shown',
              'Hidden from hiring teams',
            ]}
            isOpen={opened.includes('pay')}
            onToggle={() => toggle('pay')}
          >
            {payFields}
          </Part>
          <Part
            id="companies"
            title="Companies"
            says={[
              industries.join(', '),
              fundingStages.join(', '),
              companySizes.length > 0 ? `${companySizes.join(', ')} people` : '',
              industries.length + fundingStages.length + companySizes.length === 0
                ? 'Every kind'
                : '',
            ]}
            isOpen={opened.includes('companies')}
            onToggle={() => toggle('companies')}
          >
            <p>Leave a line empty to see every kind of company.</p>
            {companies}
          </Part>
        </Card>
        {isEdited || error || toFix > 0 || !initial.isSaved ? (
          <ActionBar
            note={
              problem ??
              (toFix > 0 ? (
                <p className={styles.error}>
                  {toFix === 1 ? 'One answer needs' : `${toFix} answers need`} a look
                </p>
              ) : isEdited ? (
                'You have changes that are not saved.'
              ) : (
                'A role and a place are enough.'
              ))
            }
          >
            <Button type="submit" variant="primary" busy={pending}>
              {pending ? 'Saving' : 'Save preferences'}
            </Button>
          </ActionBar>
        ) : null}
      </form>
      {emails}
      {isMailboxFirst ? null : mailbox}
    </SettingsFrame>
  );
}

/** One part of the settings: a line that says what is chosen, and opens to change it. */
function Part({
  id,
  title,
  says,
  isOpen,
  onToggle,
  children,
}: {
  id: PartName;
  title: string;
  /** What is chosen now, in words. Empty ones are left out. */
  says: string[];
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section id={id} className={styles.part} data-open={isOpen || undefined}>
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={`${id}-fields`}
          onClick={onToggle}
        >
          <Icon name={PART_ICON[id]} />
          <span>
            {title}
            {isOpen ? null : <small>{says.filter(Boolean).join(' · ')}</small>}
          </span>
          <Icon name="down" size="sm" />
        </button>
      </h2>
      <div id={`${id}-fields`} hidden={!isOpen} className={styles.group}>
        {children}
      </div>
    </section>
  );
}

/** The answers given before this question, each one press from being changed. */
function SoFar({
  answers,
  onChange,
  isBusy,
}: {
  answers: { icon: IconName; name: string; says: string }[];
  onChange: (step: number) => void;
  isBusy: boolean;
}) {
  return (
    <section className={styles.soFar} aria-label="Your answers so far">
      <h2>Your answers so far</h2>
      <ul>
        {answers.map((answer, index) => (
          <li key={answer.name}>
            <Icon name={answer.icon} />
            <span>
              <small>{answer.name}</small>
              {answer.says}
            </span>
            <Button variant="ghost" size="sm" disabled={isBusy} onClick={() => onChange(index)}>
              Change<span className="visually-hidden"> {answer.name.toLowerCase()}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A new question takes the keyboard and is read out. The first one does not take it. */
function HeadingFocus({ at }: { at: number }) {
  const last = useRef(at);
  useEffect(() => {
    if (last.current === at) return;
    last.current = at;
    const title = document.querySelector<HTMLElement>('[data-fill="step"] h1');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
    window.scrollTo({ top: 0 });
  }, [at]);
  return null;
}
