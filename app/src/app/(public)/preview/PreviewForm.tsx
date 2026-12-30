'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { previewAction, type PreviewState } from '@/app/actions/preview';
import { JobCard } from '@/components/job-card';
import { Button, Card, EmptyState, Field, Icon, SelectField } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { whereText } from '@/modules/matching/format';
import { ANYWHERE, KINDS, MAX_YEARS, REMOTE } from '@/modules/preview/choices';
import type { Miss } from '@/modules/preview/fit';
import { FirstIdea } from './FirstIdea';
import styles from './preview.module.css';

const START: PreviewState = {
  roles: null,
  near: [],
  error: null,
  typed: { kind: '', years: '', place: '', pay: '' },
};

/** Four answers, then the jobs. Works without scripts too: the answers travel in the request. */
export function PreviewForm({
  cities,
  next,
  nextAfterIdea,
}: {
  cities: string[];
  next: ReactNode;
  /** The last step for someone who has seen a page idea. Null: no resume is taken today. */
  nextAfterIdea: ReactNode | null;
}) {
  const [state, action, isPending] = useActionState(previewAction, START);
  const results = useRef<HTMLHeadingElement>(null);
  const { roles, near, typed, error } = state;
  /** What is on the screen: what fits, or else the nearest. */
  const shown = roles && (roles.length > 0 ? roles : near);
  /** The job to compare a resume with, and the list it was picked from. */
  const [picked, setPicked] = useState<{ from: typeof roles; roleId: number } | null>(null);
  const idea = useRef<HTMLHeadingElement>(null);
  const canAddResume = nextAfterIdea !== null && shown !== null && shown.length > 0;
  const isPicked = picked !== null && picked.from === roles;
  const pickedId = isPicked ? picked.roleId : (shown?.[0]?.roleId ?? 0);
  useEffect(() => {
    if (roles) results.current?.focus();
  }, [roles]);
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1>See open jobs that fit you</h1>
        <p>Real openings in India. No account needed, and we do not keep what you type.</p>
      </header>
      <Card className={styles.card}>
        {/* A new key puts back what was typed, which the browser clears after a send. */}
        <form
          key={JSON.stringify(typed)}
          action={action}
          className={styles.form}
          autoComplete="off"
          data-testid="preview-form"
        >
          <SelectField label="Kind of work" name="kind" required defaultValue={typed.kind}>
            <option value="" disabled>
              Choose one
            </option>
            {Object.entries(KINDS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </SelectField>
          <Field
            label="Years of experience"
            name="years"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_YEARS}
            step={1}
            required
            defaultValue={typed.years}
          />
          <SelectField label="Where" name="place" required defaultValue={typed.place}>
            <option value="" disabled>
              Choose one
            </option>
            <option value={REMOTE}>Remote in India</option>
            <option value={ANYWHERE}>Anywhere in India</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </SelectField>
          <Field
            label="Minimum pay (optional)"
            name="pay"
            inputMode="decimal"
            maxLength={12}
            placeholder="18"
            hint="Lakh a year"
            defaultValue={typed.pay}
          />
          <Button type="submit" variant="primary" busy={isPending} className={styles.go}>
            Show jobs
          </Button>
          {error ? (
            <p role="alert" className={styles.problem}>
              <Icon name="alert" size="sm" />
              {error}
            </p>
          ) : null}
        </form>
      </Card>
      {roles ? (
        <section className={styles.results} aria-busy={isPending} data-testid="preview-results">
          <h2 ref={results} tabIndex={-1}>
            {roles.length === 0
              ? 'No open job fits all of that today'
              : roles.length === 1
                ? '1 open job that fits'
                : `${roles.length} open jobs that fit`}
          </h2>
          {roles.length === 0 ? (
            near.length === 0 ? (
              <Card>
                <EmptyState title="Nothing comes close either" headingLevel={3}>
                  {wider(typed)}
                </EmptyState>
              </Card>
            ) : (
              <p className={styles.close}>
                {near.length === 1
                  ? 'This one comes closest. It says first what is different.'
                  : `These ${near.length} come closest. Each says first what is different.`}{' '}
                {wider(typed, near)}
              </p>
            )
          ) : null}
          {(shown ?? []).length === 0 ? null : (
            <ul className={styles.jobs}>
              {(shown ?? []).map((role) => (
                <JobCard
                  key={role.roleId}
                  data-testid="preview-job"
                  company={role.companyName}
                  title={role.title}
                  level={3}
                  place={whereText(role.cities, role.isRemote ? 'india' : null)}
                  pay={role.pay}
                  actions={
                    canAddResume ? (
                      <Button
                        variant="quiet"
                        aria-label={`Compare my resume with ${role.title}, ${shownName(role.companyName)}`}
                        onClick={() => {
                          setPicked({ from: roles, roleId: role.roleId });
                          idea.current?.focus({ preventScroll: true });
                          idea.current?.scrollIntoView({ block: 'start' });
                        }}
                      >
                        Compare my resume
                      </Button>
                    ) : undefined
                  }
                  foot={<WhyItFits reasons={role.reasons} isNear={roles.length === 0} />}
                />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <ExampleResult />
      )}
      {canAddResume ? (
        <FirstIdea
          key={shown.map((role) => role.roleId).join()}
          roles={shown}
          pickedId={pickedId}
          isPicked={isPicked}
          onPick={(roleId) => setPicked({ from: roles, roleId })}
          title={idea}
          before={next}
          after={nextAfterIdea}
        />
      ) : roles ? (
        next
      ) : null}
    </div>
  );
}

/**
 * What to change, from the answers that were given and from no others. With the nearest jobs on the
 * screen, only what keeps one of them out.
 */
function wider(typed: PreviewState['typed'], near: PreviewState['near'] = []): string {
  const isInTheWay = (miss: Miss) =>
    near.length === 0 || near.some((role) => role.reasons.some((reason) => reason.miss === miss));
  const ways = [
    typed.place !== ANYWHERE && isInTheWay('place') ? 'choose “Anywhere in India”' : null,
    typed.pay.trim() && isInTheWay('pay') ? 'lower the minimum pay' : null,
  ].filter((way) => way !== null);
  if (ways.length > 0) return `To see more, ${ways.join(' or ')}.`;
  return near.length > 0
    ? ''
    : 'We have little of this work on our list today. The list changes, so look again in a few days.';
}

function WhyItFits({
  reasons,
  isNear = false,
}: {
  reasons: { text: string; isFit: boolean; miss?: string }[];
  isNear?: boolean;
}) {
  return (
    <ul
      className={styles.why}
      aria-label={isNear ? 'What is different, and what fits' : 'Why it fits'}
    >
      {reasons.map((reason) => (
        <li key={reason.text} data-fits={reason.isFit} data-miss={reason.miss}>
          <Icon name={reason.isFit ? 'check' : reason.miss ? 'dash' : 'info'} size="sm" />
          {reason.text}
        </li>
      ))}
    </ul>
  );
}

/** Before the first search: what one result looks like. It says that it is an example. */
function ExampleResult() {
  return (
    <section
      className={styles.example}
      aria-labelledby="example-title"
      data-testid="preview-example"
    >
      <h2 id="example-title">What you will see</h2>
      <p>An example of one job, with why it fits.</p>
      <ul className={styles.jobs}>
        <JobCard
          company="The company"
          title="Product Manager"
          level={3}
          place="Bengaluru"
          pay={{ min: 2_400_000, max: 3_200_000, interval: 'year' }}
          foot={
            <WhyItFits
              reasons={[
                { text: 'Asks for 4 to 7 years. You have 5 years.', isFit: true },
                { text: 'In Bengaluru.', isFit: true },
                { text: 'The posted pay reaches your minimum.', isFit: true },
              ]}
            />
          }
        />
      </ul>
    </section>
  );
}
