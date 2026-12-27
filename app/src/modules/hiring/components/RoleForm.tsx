'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { postRoleAction, updateRoleAction } from '@/app/actions/hiring';
import {
  Button,
  ButtonLink,
  Card,
  Field,
  SelectField,
  TagInput,
  TextAreaField,
} from '@/components/ui';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  MAX_CONTRACT_MONTHS,
  PAY_PERIODS_FOR,
  type Engagement,
  type PostedPayPeriod,
} from '@/lib/engagement';
import { lakhOf } from '@/lib/rupees';
import type { ApplyMethod, WorkMode } from '../constants';
import { payProblem, payReadBack, readPay } from '../posted-pay';
import { DESCRIPTION_LIMIT, MAX_SKILLS, WORK_MODE_LABEL } from '../types';
import styles from './role-form.module.css';
import { RolePreview } from './RolePreview';

export interface RoleFormValues {
  title: string;
  workMode: WorkMode;
  location: string;
  description: string;
  skills: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  engagement: Engagement;
  contractMonths: number | null;
  payPeriod: PostedPayPeriod;
  payMinInr: number | null;
  payMaxInr: number | null;
  applyMethod: ApplyMethod;
  applyLink: string | null;
}

const PAY_PERIOD_CHOICE: Record<PostedPayPeriod, string> = {
  year: 'A year',
  month: 'A month',
  day: 'A day',
  project: 'The whole project',
};

const textOf = (value: number | null | undefined) => (value == null ? '' : String(value));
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

/** Everything as it is typed, so that nothing is lost when the server says no. */
function startFrom(initial: RoleFormValues | undefined) {
  const inLakh = !initial || initial.payPeriod === 'year';
  const pay = [initial?.payMinInr ?? null, initial?.payMaxInr ?? null] as const;
  return {
    title: initial?.title ?? '',
    engagement: initial?.engagement ?? ('full_time' as Engagement),
    workMode: initial?.workMode ?? ('onsite' as WorkMode),
    contractMonths: textOf(initial?.contractMonths),
    location: initial?.location ?? '',
    description: initial?.description ?? '',
    skills: initial?.skills ?? [],
    yearsFrom: textOf(initial?.experienceMinYears),
    yearsTo: textOf(initial?.experienceMaxYears),
    payPeriod: initial?.payPeriod ?? ('year' as PostedPayPeriod),
    // Lakh and rupees are kept apart: a figure typed as one is never read as the other.
    lakhFrom: inLakh && pay[0] !== null ? lakhOf(pay[0]) : '',
    lakhTo: inLakh && pay[1] !== null ? lakhOf(pay[1]) : '',
    rupeesFrom: inLakh ? '' : textOf(pay[0]),
    rupeesTo: inLakh ? '' : textOf(pay[1]),
    applyMethod: initial?.applyMethod ?? ('kaam' as ApplyMethod),
    applyLink: initial?.applyLink ?? '',
  };
}
export type TypedRole = ReturnType<typeof startFrom>;

type Place = 'skills' | 'yearsTo' | 'payFrom' | 'payTo';

/** Post a role, or edit one, with what candidates will see beside it. `roleId` set means edit. */
export function RoleForm({
  roleId,
  initial,
  company,
  logo,
}: {
  roleId?: number;
  initial?: RoleFormValues;
  company: { name: string; isReviewed: boolean };
  logo?: string | null;
}) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [wrong, setWrong] = useState<Partial<Record<Place, string>>>({});
  const [typed, setTyped] = useState(() => startFrom(initial));
  const set = (change: Partial<TypedRole>) => {
    setTyped((now) => ({ ...now, ...change }));
    setWrong({});
  };

  const { engagement, payPeriod, applyMethod } = typed;
  const [payFromKey, payToKey] =
    payPeriod === 'year'
      ? (['lakhFrom', 'lakhTo'] as const)
      : (['rupeesFrom', 'rupeesTo'] as const);
  const payMinInr = readPay(payPeriod, typed[payFromKey]);
  const payMaxInr = readPay(payPeriod, typed[payToKey]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A skill that was typed and not added yet counts too.
    const unfinished = String(new FormData(event.currentTarget).get('add-skill') ?? '');
    const skills = separate([...typed.skills, unfinished]);
    const yearsFrom = numberOf(typed.yearsFrom);
    const yearsTo = numberOf(typed.yearsTo);
    const found: Partial<Record<Place, string>> = {};
    if (skills.length > MAX_SKILLS) found.skills = `List at most ${MAX_SKILLS} skills.`;
    if (yearsFrom !== null && yearsTo !== null && yearsFrom > yearsTo) {
      found.yearsTo = 'This is less than where it starts.';
    }
    const from = payProblem(payPeriod, payMinInr);
    const to = payProblem(payPeriod, payMaxInr);
    if (from) found.payFrom = from;
    if (to) found.payTo = to;
    if (!from && !to && payMinInr !== null && payMaxInr !== null && payMinInr > payMaxInr) {
      found.payTo = 'This is less than where it starts.';
    }
    setError(null);
    setWrong(found);
    const [first] = Object.keys(found);
    if (first) {
      const place = document.getElementById(`${id}-${first}`);
      (place?.matches('input') ? place : place?.querySelector('input'))?.focus({
        preventScroll: true,
      });
      // In the middle, clear of the bars at the top and the bottom.
      place?.scrollIntoView({ block: 'center' });
      return;
    }
    const input = {
      title: typed.title,
      workMode: typed.workMode,
      location: typed.location,
      description: typed.description,
      skills,
      experienceMinYears: yearsFrom,
      experienceMaxYears: yearsTo,
      engagement,
      contractMonths: engagement === 'contract' ? numberOf(typed.contractMonths) : null,
      payPeriod,
      payMinInr,
      payMaxInr,
      applyMethod,
      applyLink: applyMethod === 'link' ? typed.applyLink : null,
    };
    start(async () => {
      if (roleId) {
        const result = await updateRoleAction(roleId, input);
        if (!result.ok) return setError(result.error);
        router.push(`/hiring/roles/${roleId}`);
      } else {
        const result = await postRoleAction(input);
        if (!result.ok) return setError(result.error);
        router.push(`/hiring/roles/${result.roleId}`);
      }
      router.refresh();
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} data-testid="role-form">
      <Card className={styles.fields}>
        <section aria-labelledby={`${id}-what`}>
          <h2 id={`${id}-what`}>The role</h2>
          <Field
            label="Role title"
            name="title"
            value={typed.title}
            onChange={(event) => set({ title: event.target.value })}
            maxLength={200}
            autoComplete="off"
            required
          />
          <div className={styles.choices}>
            <SelectField
              label="Kind of work"
              name="engagement"
              value={engagement}
              onChange={(event) => {
                const next = event.target.value as Engagement;
                // A salary is not a day rate: each kind of work has its own ways to quote pay.
                set({ engagement: next, payPeriod: PAY_PERIODS_FOR[next][0] as PostedPayPeriod });
              }}
            >
              {ENGAGEMENTS.map((kind) => (
                <option key={kind} value={kind}>
                  {ENGAGEMENT_LABEL[kind]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Where the work happens"
              name="workMode"
              value={typed.workMode}
              onChange={(event) => set({ workMode: event.target.value as WorkMode })}
            >
              {(Object.keys(WORK_MODE_LABEL) as WorkMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {WORK_MODE_LABEL[mode]}
                </option>
              ))}
            </SelectField>
            {engagement === 'contract' ? (
              <Field
                label="Length of the contract (months)"
                name="contractMonths"
                type="number"
                min={1}
                max={MAX_CONTRACT_MONTHS}
                step={1}
                value={typed.contractMonths}
                onChange={(event) => set({ contractMonths: event.target.value })}
                required
              />
            ) : null}
          </div>
          <Field
            label="Location"
            name="location"
            value={typed.location}
            onChange={(event) => set({ location: event.target.value })}
            maxLength={200}
            autoComplete="off"
            required
            hint="A city, or “India” for a role that is remote within India."
          />
        </section>
        <section aria-labelledby={`${id}-who`}>
          <h2 id={`${id}-who`}>What they will do, and who fits</h2>
          <TextAreaField
            label="Description"
            name="description"
            value={typed.description}
            onChange={(event) => set({ description: event.target.value })}
            rows={10}
            maxLength={DESCRIPTION_LIMIT}
            required
            hint="Plain text. Candidates see it exactly as typed."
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
          <div className={styles.pair}>
            <Field
              label="Experience from"
              name="experienceMinYears"
              type="number"
              min={0}
              max={50}
              step={1}
              value={typed.yearsFrom}
              onChange={(event) => set({ yearsFrom: event.target.value })}
              hint="Years, optional"
            />
            <Field
              id={`${id}-yearsTo`}
              label="Experience to"
              name="experienceMaxYears"
              type="number"
              min={0}
              max={50}
              step={1}
              value={typed.yearsTo}
              onChange={(event) => set({ yearsTo: event.target.value })}
              hint="Years, optional"
              error={wrong.yearsTo}
            />
          </div>
        </section>
        <section aria-labelledby={`${id}-pay`}>
          <h2 id={`${id}-pay`}>Pay</h2>
          <p>Candidates see it with the role. Leave both empty to publish no pay.</p>
          <SelectField
            className={styles.half}
            label="Pay is for"
            name="payPeriod"
            value={payPeriod}
            onChange={(event) => set({ payPeriod: event.target.value as PostedPayPeriod })}
          >
            {PAY_PERIODS_FOR[engagement].map((period) => (
              <option key={period} value={period}>
                {PAY_PERIOD_CHOICE[period]}
              </option>
            ))}
          </SelectField>
          <div className={styles.pair}>
            <Field
              id={`${id}-payFrom`}
              label="Pay from"
              name="payFrom"
              inputMode={payPeriod === 'year' ? 'decimal' : 'numeric'}
              autoComplete="off"
              maxLength={20}
              value={typed[payFromKey]}
              onChange={(event) => set({ [payFromKey]: event.target.value })}
              hint={payReadBack(payPeriod, typed[payFromKey])}
              error={wrong.payFrom}
            />
            <Field
              id={`${id}-payTo`}
              label="Pay to"
              name="payTo"
              inputMode={payPeriod === 'year' ? 'decimal' : 'numeric'}
              autoComplete="off"
              maxLength={20}
              value={typed[payToKey]}
              onChange={(event) => set({ [payToKey]: event.target.value })}
              hint={payReadBack(payPeriod, typed[payToKey])}
              error={wrong.payTo}
            />
          </div>
        </section>
        <section aria-labelledby={`${id}-apply`}>
          <h2 id={`${id}-apply`}>Applying</h2>
          <SelectField
            className={styles.half}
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
              label="Apply link"
              name="applyLink"
              type="url"
              value={typed.applyLink}
              onChange={(event) => set({ applyLink: event.target.value })}
              maxLength={1000}
              required
              hint="Must start with https://"
            />
          ) : null}
        </section>
      </Card>
      <RolePreview
        typed={typed}
        pay={{
          min: payProblem(payPeriod, payMinInr) ? null : payMinInr,
          max: payProblem(payPeriod, payMaxInr) ? null : payMaxInr,
          interval: payPeriod,
        }}
        company={company}
        logo={logo}
        isNew={!roleId}
      />
      <Card className={styles.foot}>
        <p role="alert" hidden={!error}>
          {error}
        </p>
        <Button type="submit" variant="primary" busy={pending}>
          {roleId ? 'Save changes' : 'Post role'}
        </Button>
        <ButtonLink href={roleId ? `/hiring/roles/${roleId}` : '/hiring/roles'} variant="ghost">
          Cancel
        </ButtonLink>
      </Card>
    </form>
  );
}
