'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { savePreferencesAction } from '@/app/actions/profile';
import { Button, Card, CardHeader, Field, Icon, SelectField, useToast } from '@/components/ui';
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
import { TagInput } from './TagInput';
import styles from './profile.module.css';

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
      <div className={styles.seg}>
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

export interface PreferencesFormProps {
  initial: Preferences;
  /** The candidate's own figures. Sent only to the candidate's own screen. */
  pay: OwnPay;
  /** Where to go after the first save (the first-run flow continues to the profile). */
  firstRun: boolean;
}

export function PreferencesForm({ initial, pay, firstRun }: PreferencesFormProps) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [roleTitles, setRoleTitles] = useState(initial.roleTitles);
  const [locations, setLocations] = useState(initial.locations);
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

  function submit() {
    const minimum = toRupees(minimumPay);
    const current = toRupees(currentPay);
    if (minimum === null) {
      setError('Enter the least fixed pay you would accept. Hiring teams never see it.');
      return;
    }
    if (minimum === 'bad' || current === 'bad') {
      setError('Enter pay in lakhs a year as a number, like 32 or 32.5.');
      return;
    }
    setError(null);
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
      if (firstRun) router.push('/profile');
      router.refresh();
    });
  }

  return (
    <form
      className={styles.narrowCol}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Card>
        <CardHeader
          level={1}
          title="What you want"
          subtitle="Used to decide which roles to show you. Leave a group empty if you have no preference."
        />
        <div className={styles.section}>
          <TagInput
            label="Roles you want"
            noun="role"
            values={roleTitles}
            onChange={setRoleTitles}
            max={LIMITS.preferenceValues}
            placeholder="For example, Product Manager"
            hint="Add up to 10 job titles. Press Enter after each."
          />
        </div>
        <div className={styles.section}>
          <TagInput
            label="Where"
            noun="location"
            values={locations}
            onChange={setLocations}
            max={LIMITS.preferenceValues}
            placeholder="City"
            suggestions={CITY_SUGGESTIONS}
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
        <div className={styles.section}>
          <Toggles
            label="Kind of work"
            options={ENGAGEMENTS}
            names={ENGAGEMENT_LABEL}
            chosen={engagements}
            onChange={setEngagements}
          />
        </div>
        <div className={styles.section}>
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
        <div className={styles.section}>
          <div className={styles.grid2}>
            <SelectField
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
        </div>
        <div className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Pay</h2>
          </div>
          <div className={styles.grid2}>
            <Field
              label="Minimum fixed pay you would accept (₹ lakh a year)"
              name="minimumPayLakhs"
              value={minimumPay}
              onChange={(event) => setMinimumPay(event.target.value)}
              inputMode="decimal"
              placeholder="For example, 32"
              autoComplete="off"
              required
            />
            <Field
              label="Current fixed pay (₹ lakh a year, optional)"
              name="currentPayLakhs"
              value={currentPay}
              onChange={(event) => setCurrentPay(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
            />
          </div>
          <p className={styles.private}>
            <Icon name="lock" size="sm" />
            Hiring teams never see these numbers. They only filter what you are shown. A contract or
            project rate is never compared with them.
          </p>
        </div>
        <div className={styles.foot}>
          {error ? (
            <p className={styles.formError} role="alert">
              {error}
            </p>
          ) : null}
          <span className={styles.footNote} />
          <Button type="submit" variant="primary" busy={pending}>
            {pending ? 'Saving' : 'Save preferences'}
          </Button>
        </div>
      </Card>
    </form>
  );
}
