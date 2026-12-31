'use client';

import { useEffect, useId, useState } from 'react';
import {
  addApplicationAction,
  findAppliedJobAction,
  markAppliedAction,
} from '@/app/actions/applied';
import { Problem, reach, useRun } from '@/components/forms';
import { Button, Dialog, Drawer, Field, Fieldset, Icon, useToast } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import styles from './outreach.module.css';

/** Where people apply, as it is said after "You applied on". */
const SITES = [
  { value: 'the company’s site', label: 'Company’s site' },
  { value: 'Naukri', label: 'Naukri' },
  { value: 'LinkedIn', label: 'LinkedIn' },
  { value: 'Indeed', label: 'Indeed' },
];
const OTHER = 'other';

function DayAndSite({ today, site }: { today: string; site: string | null }) {
  const [at, setAt] = useState(
    site === null ? '' : SITES.some(({ value }) => value === site) ? site : OTHER,
  );
  return (
    <>
      <Fieldset className={styles.ways}>
        <legend>Where did you apply?</legend>
        <div>
          {[...SITES, { value: OTHER, label: 'Somewhere else' }].map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="at"
                value={value}
                checked={at === value}
                onChange={() => setAt(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </Fieldset>
      {at === OTHER ? (
        <Field
          name="site"
          label="Which site or person?"
          maxLength={60}
          defaultValue={site ?? undefined}
        />
      ) : null}
      <Field name="on" label="When?" type="date" defaultValue={today} max={today} required />
    </>
  );
}
const dayAndSiteIn = (form: FormData) => {
  const at = String(form.get('at') ?? '');
  return {
    on: String(form.get('on') ?? ''),
    site: at === OTHER ? String(form.get('site') ?? '') : at,
  };
};

/** On a job: they applied for it somewhere else. */
export function IApplied({
  roleId,
  title,
  today,
  site,
}: {
  roleId: number;
  title: string;
  /** The day in India, YYYY-MM-DD. */
  today: string;
  /** Where they found it. */
  site: string | null;
}) {
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const close = () => {
    setIsOpen(false);
    setError(null);
  };
  return (
    <>
      <Button aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
        <Icon name="check" size="sm" />I applied
      </Button>
      <Dialog
        title="You applied for this job"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button type="submit" form={id} variant="primary" busy={pending}>
              Save
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Go back
            </Button>
          </>
        }
      >
        <form
          id={id}
          className={styles.selfSent}
          onSubmit={(event) => {
            event.preventDefault();
            const values = dayAndSiteIn(new FormData(event.currentTarget));
            run(
              () => markAppliedAction(roleId, values),
              () => {
                close();
                toast(`${title} is in your applications.`);
              },
            );
          }}
        >
          <DayAndSite today={today} site={site ?? SITES[0]!.value} />
          <p>Rolish sends nothing. It costs no pitch, and only you see it.</p>
          <Problem error={error} />
        </form>
      </Dialog>
    </>
  );
}

interface Found {
  roleId: number;
  title: string;
  company: string;
}
const WAIT_MS = 250;

/** An application made somewhere else, for a job on Rolish or one that is typed in. */
export function AddApplication({
  today,
  label = 'Add an application',
}: {
  today: string;
  label?: string;
}) {
  const { pending, error, run, setError } = useRun();
  const toast = useToast();
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [found, setFound] = useState<Found[]>([]);
  const [chosen, setChosen] = useState<Found | null>(null);
  const words = title.trim() && company.trim() ? `${title} ${company}` : '';

  useEffect(() => {
    if (!isOpen || !words) return;
    let isLate = false;
    const timer = setTimeout(async () => {
      const result = await reach(() => findAppliedJobAction(words));
      if (!isLate) setFound(result.ok ? result.jobs : []);
    }, WAIT_MS);
    return () => {
      isLate = true;
      clearTimeout(timer);
    };
  }, [words, isOpen]);

  const close = () => {
    setIsOpen(false);
    setError(null);
    setTitle('');
    setCompany('');
    setFound([]);
    setChosen(null);
  };
  return (
    <>
      <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
        <Icon name="send" size="sm" />
        {label}
      </Button>
      <Drawer
        title="Add an application"
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          <>
            <Button type="submit" form={id} variant="primary" busy={pending}>
              Save application
            </Button>
            <Button variant="quiet" disabled={pending} onClick={close}>
              Cancel
            </Button>
          </>
        }
      >
        <form
          id={id}
          className={styles.selfSent}
          data-testid="add-application"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const values = dayAndSiteIn(form);
            run(
              () =>
                chosen
                  ? markAppliedAction(chosen.roleId, values)
                  : addApplicationAction({
                      ...values,
                      title,
                      company,
                      link: String(form.get('link') ?? ''),
                    }),
              () => {
                const name = chosen?.company ?? company;
                close();
                toast(`Your application to ${shownName(name)} is saved.`);
              },
            );
          }}
        >
          {chosen ? (
            <div className={styles.chosenJob}>
              <span>
                <b>{chosen.title}</b>
                <small>{shownName(chosen.company)}</small>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setChosen(null)}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <Field
                name="title"
                label="Job title"
                required
                minLength={2}
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
              <Field
                name="company"
                label="Company"
                required
                minLength={2}
                maxLength={120}
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
              {words && found.length > 0 ? (
                <div className={styles.foundJobs} role="group" aria-label="Is it one of these?">
                  <p>Is it one of these?</p>
                  {found.map((job) => (
                    <button key={job.roleId} type="button" onClick={() => setChosen(job)}>
                      <span>
                        <b>{job.title}</b>
                        <small>{shownName(job.company)}</small>
                      </span>
                      <Icon name="next" size="sm" />
                    </button>
                  ))}
                </div>
              ) : null}
              <Field
                name="link"
                label="Link to the job (optional)"
                inputMode="url"
                maxLength={1000}
              />
            </>
          )}
          <DayAndSite today={today} site={null} />
          <p>Rolish sends nothing. It costs no pitch, and only you see it.</p>
          <Problem error={error} />
        </form>
      </Drawer>
    </>
  );
}
