import type { ReactNode } from 'react';
import { CurrencyField } from '@/components/forms';
import { Button, Field, Icon, SelectField, SuggestField } from '@/components/ui';
import { isInLakh } from '@/lib/pay-figures';
import { rolePlacesLike } from '@/modules/roles/role-place';
import {
  ENGAGEMENT_LABEL,
  ENGAGEMENTS,
  PAY_PERIODS_FOR,
  type Engagement,
  type PostedPayPeriod,
} from '@/lib/engagement';
import type { WorkMode } from '../constants';
import type { checkRole } from '../role-check';
import type { TypedRole } from '../role-draft';
import { WORK_MODE_LABEL } from '../types';
import styles from './role-form.module.css';

const PERIOD_LABEL: Record<PostedPayPeriod, string> = {
  year: 'A year',
  month: 'A month',
  day: 'A day',
  project: 'The whole project',
};

/**
 * What the sentence of the form asks, on a phone: a field for each thing, in three parts, with what
 * is wrong right under it. The names, the labels and the ids are those of the gaps in the sentence.
 */
export function RoleStartFields({
  id,
  typed,
  set,
  setPlace,
  addPlace,
  setCurrency,
  wrong,
  payFromKey,
  payToKey,
  part,
  children,
}: {
  id: string;
  typed: TypedRole;
  set: (change: Partial<TypedRole>) => void;
  setPlace: (at: number, place: string) => void;
  /** Null: there is no room for another yet. */
  addPlace: (() => void) | null;
  setCurrency: (currency: string) => void;
  wrong: ReturnType<typeof checkRole>;
  payFromKey: 'lakhFrom' | 'rupeesFrom';
  payToKey: 'lakhTo' | 'rupeesTo';
  /** Marks a section as one part of the form. */
  part: (at: number) => object;
  /** Under the figures of the pay. */
  children: ReactNode;
}) {
  const { engagement, payPeriod, payCurrency } = typed;
  const inYears = isInLakh(payPeriod, payCurrency);
  const place = {
    placeholder: typed.workMode === 'remote' ? 'Country' : 'City',
    maxLength: 200,
    find: rolePlacesLike,
  };
  const figure = {
    inputMode: inYears ? ('decimal' as const) : ('numeric' as const),
    maxLength: 20,
    before: payCurrency === 'INR' ? '₹' : payCurrency,
    after: inYears ? 'lakh' : undefined,
    autoComplete: 'off',
  };
  const years = {
    inputMode: 'numeric' as const,
    maxLength: 3,
    placeholder: 'Any',
    after: 'years',
    autoComplete: 'off',
  };
  return (
    <>
      <section aria-labelledby={`${id}-need`} {...part(0)}>
        <h2 id={`${id}-need`} tabIndex={-1}>
          The role
        </h2>
        <Field
          id={`${id}-title`}
          label="Role title"
          name="title"
          value={typed.title}
          onChange={(event) => set({ title: event.target.value })}
          placeholder="For example, Data Engineer"
          maxLength={200}
          autoComplete="off"
          aria-required
          error={wrong.title}
        />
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
        {engagement === 'contract' ? (
          <Field
            id={`${id}-contractMonths`}
            label="Length of the contract (months)"
            name="contractMonths"
            inputMode="numeric"
            maxLength={3}
            value={typed.contractMonths}
            onChange={(event) => set({ contractMonths: event.target.value })}
            autoComplete="off"
            aria-required
            error={wrong.contractMonths}
          />
        ) : null}
      </section>
      <section aria-labelledby={`${id}-where`} {...part(1)}>
        <h2 id={`${id}-where`} tabIndex={-1}>
          Place and experience
        </h2>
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
        <SuggestField
          {...place}
          id={`${id}-location`}
          label="Location"
          name="location"
          value={typed.location}
          onChange={(location) => set({ location })}
          aria-required
          error={wrong.location}
        />
        <div id={`${id}-morePlaces`} className={styles.places}>
          {typed.morePlaces.map((other, index) => (
            <SuggestField
              {...place}
              key={index}
              label={`Place ${index + 2}`}
              name="morePlaces"
              value={other}
              onChange={(next) => setPlace(index, next)}
              error={index === typed.morePlaces.length - 1 ? wrong.morePlaces : undefined}
            />
          ))}
          {addPlace ? (
            <Button size="sm" variant="ghost" onClick={addPlace}>
              <Icon name="plus" size="sm" />
              Add another place
            </Button>
          ) : null}
        </div>
        <div className={styles.range}>
          <Field
            {...years}
            id={`${id}-yearsFrom`}
            label="Experience from"
            name="experienceMinYears"
            value={typed.yearsFrom}
            onChange={(event) => set({ yearsFrom: event.target.value })}
            error={wrong.yearsFrom}
          />
          <Field
            {...years}
            id={`${id}-yearsTo`}
            label="Experience to"
            name="experienceMaxYears"
            value={typed.yearsTo}
            onChange={(event) => set({ yearsTo: event.target.value })}
            error={wrong.yearsTo}
          />
        </div>
      </section>
      <section aria-labelledby={`${id}-pay`} {...part(2)}>
        <h2 id={`${id}-pay`} tabIndex={-1}>
          Pay
        </h2>
        <CurrencyField name="payCurrency" value={payCurrency} onChange={setCurrency} />
        <SelectField
          label="Pay is for"
          name="payPeriod"
          value={payPeriod}
          onChange={(event) => set({ payPeriod: event.target.value as PostedPayPeriod })}
        >
          {PAY_PERIODS_FOR[engagement].map((period) => (
            <option key={period} value={period}>
              {`${PERIOD_LABEL[period as PostedPayPeriod]}${
                isInLakh(period as PostedPayPeriod, payCurrency) ? ', in lakh' : ''
              }`}
            </option>
          ))}
        </SelectField>
        <div className={styles.range}>
          <Field
            {...figure}
            id={`${id}-payFrom`}
            label="Pay from"
            name="payFrom"
            value={typed[payFromKey]}
            onChange={(event) => set({ [payFromKey]: event.target.value })}
            error={wrong.payFrom}
          />
          <Field
            {...figure}
            id={`${id}-payTo`}
            label="Pay to"
            name="payTo"
            value={typed[payToKey]}
            onChange={(event) => set({ [payToKey]: event.target.value })}
            error={wrong.payTo}
          />
        </div>
        <div className={styles.under}>{children}</div>
      </section>
    </>
  );
}
