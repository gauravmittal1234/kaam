'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { searchCompaniesAction, writeToCompanyAction } from '@/app/actions/reach';
import { Problem, reach } from '@/components/forms';
import { Button, Card, CardBody, CompanyMark, Field, Icon, SelectField } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { CompanyChoice } from '../types';
import styles from './reach.module.css';

const SEARCH_AFTER_MS = 250;
const SIZES = [
  ['', 'Not sure'],
  ['small', 'Under 50 people'],
  ['mid', '50 to 500 people'],
  ['large', 'Over 500 people'],
] as const;

/** A company and the work they would do there: enough to start a pitch that answers no post. */
export function WriteToCompany({
  wanted,
  company = null,
}: {
  wanted: string[];
  /** Chosen already, on the page of the company. */
  company?: CompanyChoice | null;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [choices, setChoices] = useState<CompanyChoice[]>([]);
  const [chosen, setChosen] = useState<CompanyChoice | null>(company);
  const [website, setWebsite] = useState('');
  const [work, setWork] = useState(wanted[0] ?? '');
  const [size, setSize] = useState('');
  const [missing, setMissing] = useState<{ company?: string; website?: string; work?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const asked = name.trim();

  useEffect(() => {
    if (chosen || asked.length < 2) return;
    let isOld = false;
    const timer = setTimeout(async () => {
      const result = await reach(() => searchCompaniesAction(asked));
      // Without the list the company can still be named with its website.
      if (!isOld) setChoices(result.ok ? result.companies : []);
    }, SEARCH_AFTER_MS);
    return () => {
      isOld = true;
      clearTimeout(timer);
    };
  }, [asked, chosen]);
  const shown = chosen || asked.length < 2 ? [] : choices;

  const send = (event: FormEvent) => {
    event.preventDefault();
    const found: typeof missing = {};
    if (!chosen && asked.length < 2) found.company = 'Add the company name.';
    else if (!chosen && !website.trim()) {
      found.website = 'Pick the company from the list, or add its website.';
    }
    if (work.trim().length < 3) found.work = 'Say what kind of work you would do there.';
    setMissing(found);
    setError(null);
    const [first] = Object.keys(found);
    if (first) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    start(async () => {
      const result = await reach(() =>
        writeToCompanyAction({
          companyId: chosen?.id ?? null,
          company: chosen ? '' : asked,
          website: chosen ? '' : website,
          work,
          sizeTier: chosen || !size ? null : size,
        }),
      );
      if (result.ok) router.push(`/pitches/${result.pitchId}`);
      else setError(result.error);
    });
  };

  return (
    <Card>
      <CardBody>
        <form ref={form} className={styles.form} onSubmit={send} noValidate>
          {chosen ? (
            <div className={styles.chosen} data-testid="chosen-company">
              <CompanyMark name={chosen.name} size="md" />
              <p className={styles.words}>
                <b>{chosen.name}</b>
                {chosen.websiteDomain ? <small>{chosen.websiteDomain}</small> : null}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setChosen(null)} disabled={pending}>
                Change<span className="visually-hidden"> the company</span>
              </Button>
            </div>
          ) : (
            <>
              <div>
                <Field
                  label="Company"
                  name="company"
                  maxLength={120}
                  autoComplete="off"
                  value={name}
                  error={missing.company}
                  onChange={(event) => {
                    setName(event.target.value);
                    setMissing({ ...missing, company: undefined });
                  }}
                />
                {shown.length > 0 ? (
                  <ul className={styles.choices} aria-label="Companies on Rolish">
                    {shown.map((company) => (
                      <li key={company.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setChosen(company);
                            setMissing({});
                            form.current?.querySelector<HTMLElement>('[name="work"]')?.focus();
                          }}
                        >
                          <CompanyMark name={company.name} size="sm" />
                          <span className={styles.words}>
                            <b>{shownName(company.name)}</b>
                            {company.websiteDomain ? <small>{company.websiteDomain}</small> : null}
                          </span>
                          <Icon name="next" size="sm" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="visually-hidden" role="status">
                  {shown.length > 0 ? `${shown.length} companies found below` : ''}
                </p>
              </div>
              <div className={styles.pair}>
                <Field
                  label="Company website"
                  name="website"
                  maxLength={300}
                  inputMode="url"
                  autoComplete="off"
                  hint="Needed if it is not in the list. We read it to write your pitch."
                  value={website}
                  error={missing.website}
                  onChange={(event) => {
                    setWebsite(event.target.value);
                    setMissing({ ...missing, website: undefined });
                  }}
                />
                <SelectField
                  label="How big is it?"
                  name="size"
                  hint="In a small company the founder gets it first."
                  value={size}
                  onChange={(event) => setSize(event.target.value)}
                >
                  {SIZES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
              </div>
            </>
          )}
          <Field
            label="What work would you do there?"
            name="work"
            maxLength={100}
            hint="A kind of work, such as “Operations manager”. It need not be a job they have."
            value={work}
            error={missing.work}
            onChange={(event) => {
              setWork(event.target.value);
              setMissing({ ...missing, work: undefined });
            }}
          />
          <Problem error={error} />
          {pending ? (
            <p className={styles.small} role="status">
              Opening the company’s website. This takes a few seconds.
            </p>
          ) : null}
          <div className={styles.acts}>
            <Button type="submit" variant="primary" busy={pending}>
              Write the pitch
            </Button>
            <p className={styles.small}>Nothing is sent. You read it first.</p>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
