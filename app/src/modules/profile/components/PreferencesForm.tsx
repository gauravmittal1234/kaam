'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { savePreferencesAction } from '@/app/actions/profile';
import {
  Button,
  Card,
  CardHeader,
  Field,
  Icon,
  PageHeader,
  SelectField,
  Stack,
  useToast,
  TagInput,
} from '@/components/ui';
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
import styles from './form.module.css';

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
}

export function PreferencesForm({
  initial,
  pay,
  firstRun,
  hasProfile,
  fromProfile = { roles: [], hasJob: false, city: null },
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
  // Open from the start for someone who chose here before.
  const hasCompanyWishes =
    initial.industries.length + initial.fundingStages.length + initial.companySizes.length > 0;
  const [engagements, setEngagements] = useState(initial.engagements as Engagement[]);
  const [notice, setNotice] = useState(
    initial.noticePeriodDays === null ? '' : String(initial.noticePeriodDays),
  );
  const [minimumPay, setMinimumPay] = useState(toLakhs(pay.minimumPayInr));
  const [currentPay, setCurrentPay] = useState(toLakhs(pay.currentPayInr));

  function submit() {
    const minimum = toRupees(minimumPay);
    const current = toRupees(currentPay);
    const found: Wrong = {};
    if (roleTitles.length === 0) found.roles = 'Add at least one role you want.';
    if (locations.length === 0 && !isOpenToRemote) found.places = 'Add a city, or choose remote.';
    if (minimum === null) found.minimum = 'Enter the least fixed pay you would accept.';
    if (minimum === 'bad') found.minimum = NOT_A_NUMBER;
    if (current === 'bad') found.current = NOT_A_NUMBER;
    setError(null);
    setWrong(found);
    if (minimum === null || minimum === 'bad' || current === 'bad' || Object.keys(found).length) {
      // The first message may be far from the button that was pressed.
      const [first] = Object.keys(found);
      document.getElementById(`${id}-${first}`)?.scrollIntoView({ block: 'center' });
      return;
    }
    const input: PreferencesInput = {
      roleTitles,
      locations,
      isOpenToRemote,
      industries,
      fundingStages,
      companySizes,
      engagements,
      noticePeriodDays: notice === '' ? null : Number(notice),
      minimumPayInr: minimum,
      currentPayInr: current,
    };
    start(async () => {
      const result = await savePreferencesAction(input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast('Preferences saved.');
      if (hasProfile) router.push('/matches');
      router.refresh();
    });
  }

  const { city } = fromProfile;
  const cities = city
    ? [city, ...CITY_SUGGESTIONS.filter((name) => name.toLowerCase() !== city.toLowerCase())]
    : CITY_SUGGESTIONS;
  const toFix = Object.keys(wrong).length;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Stack>
        <div className={styles.top}>
          {firstRun ? <SetupStep step={2} /> : null}
          <PageHeader
            title="What you want"
            subtitle="This decides which jobs you are shown. Only a role, a place and your minimum pay are needed."
          />
        </div>

        <Card id={`${id}-roles`}>
          <CardHeader title="Roles" />
          <div className={styles.group}>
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
            <Toggles
              label="Kind of work"
              options={ENGAGEMENTS}
              names={ENGAGEMENT_LABEL}
              chosen={engagements}
              onChange={setEngagements}
            />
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
          </div>
        </Card>

        <Card id={`${id}-places`}>
          <CardHeader title="Places" />
          <div className={styles.group}>
            <TagInput
              label="Where"
              noun="location"
              values={locations}
              onChange={setLocations}
              max={LIMITS.preferenceValues}
              placeholder="Type a city"
              suggestions={cities}
              error={wrong.places}
            />
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={isOpenToRemote}
                onChange={(event) => setRemote(event.target.checked)}
              />
              Open to remote roles
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader title="Pay" />
          <div className={styles.group}>
            <p className={styles.private}>
              <Icon name="lock" size="sm" />
              <span>
                <b>Hiring teams never see these numbers.</b> They only filter what you are shown. A
                contract or project rate is never compared with them.
              </span>
            </p>
            <div className={styles.grid2}>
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
                required
              />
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
          </div>
        </Card>

        <Card>
          <details className={styles.optional} open={hasCompanyWishes || undefined}>
            <summary>
              <span>
                Narrow by company <small>(optional)</small>
              </span>
              <Icon name="down" size="sm" />
            </summary>
            <div className={styles.group}>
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
            </div>
          </details>
        </Card>

        <div className={styles.saveBar}>
          <div className={styles.saveNote}>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : toFix > 0 ? (
              <p className={styles.error}>
                {toFix === 1 ? 'One answer needs' : `${toFix} answers need`} a look
              </p>
            ) : hasProfile ? (
              <p>Then we look for jobs that fit.</p>
            ) : null}
          </div>
          <Button type="submit" variant="primary" busy={pending}>
            {pending ? 'Saving' : 'Save preferences'}
          </Button>
        </div>
      </Stack>
    </form>
  );
}
