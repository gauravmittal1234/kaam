'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { addJobAction, readJobAction } from '@/app/actions/reach';
import { Problem, reach } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  ActionBar,
  Short,
  Wide,
} from '@/components/ui';
import {
  JOB_TYPES,
  MIN_POSTING_CHARS,
  PASTE_CHARS,
  POSTING_CHARS,
  WORK_MODES,
  type JobDraft,
  type JobRead,
  type ReadDraft,
} from '../types';
import { moneyInWords } from '@/lib/rupees';
import { readPay } from '../text';
import { Cautions } from './Cautions';
import styles from './reach.module.css';

type Step = { kind: 'ask' } | JobRead;
type Missing = Partial<Record<keyof JobDraft, string>>;

/** A link or a post goes in; what was read comes back to be checked; then it is kept. */
export function AddJob({
  base = '/matches',
}: {
  /** The screen a job opens on once it is there: its number is added to this. */
  base?: '/matches' | '/ready';
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'ask' });
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);

  // What changed is above the button that was pressed.
  useEffect(() => {
    if (step.kind === 'ask') return;
    const box = step.kind === 'need_text' ? top.current?.querySelector('textarea') : null;
    (box ?? top.current)?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const read = (what: string, link = '') => {
    setError(null);
    start(async () => {
      const result = await reach(() => readJobAction({ text: what, link }));
      if (!result.ok) setError(result.error);
      else {
        if (result.read.kind === 'need_text') setText('');
        setStep(result.read);
      }
    });
  };
  const startAgain = () => {
    setText('');
    setError(null);
    setStep({ kind: 'ask' });
  };

  if (step.kind === 'draft') {
    return (
      <div ref={top} tabIndex={-1} className={styles.step}>
        <CheckJob
          key={`${step.draft.link} ${step.draft.title}`}
          read={step}
          onStartAgain={startAgain}
          onSaved={(roleId) => router.push(`${base}/${roleId}`)}
        />
      </div>
    );
  }
  if (step.kind === 'known') {
    return (
      <Card>
        <div ref={top} tabIndex={-1} className={styles.step}>
          <CardHeader title="You already have this job" />
          <CardBody className={styles.form}>
            <p>It is in your jobs, with how it fits you.</p>
            <div className={styles.acts}>
              <ButtonLink href={`${base}/${step.roleId}`} variant="primary">
                Open it
              </ButtonLink>
              <Button variant="ghost" onClick={startAgain}>
                Add another
              </Button>
            </div>
          </CardBody>
        </div>
      </Card>
    );
  }
  if (step.kind === 'several') {
    return (
      <Card>
        <div ref={top} tabIndex={-1} className={styles.step}>
          <CardHeader
            title={`There are ${step.jobs.length} jobs here`}
            subtitle="Pick the one you want. You can add another after it."
          />
          <ul className={styles.several} aria-busy={pending}>
            {step.jobs.map((job) => (
              <li key={job.link ?? job.title}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (job.link) read(job.link);
                    else if (step.read) {
                      setStep({
                        ...step.read,
                        draft: { ...step.read.draft, title: job.title },
                        notes: [
                          'The post has other jobs too. Take their text out below, and add the place and pay of this one.',
                          ...step.read.notes,
                        ],
                      });
                    }
                  }}
                >
                  <span className={styles.words}>
                    <b>{job.title}</b>
                    {job.place ? <small>{job.place}</small> : null}
                  </span>
                  <Icon name="next" size="sm" />
                </button>
              </li>
            ))}
          </ul>
          <CardBody className={styles.form}>
            {pending ? <Reading /> : null}
            {error ? <Problem error={error} /> : null}
            <div>
              <Button variant="ghost" onClick={startAgain} disabled={pending}>
                Start again
              </Button>
            </div>
          </CardBody>
        </div>
      </Card>
    );
  }

  const needed = step.kind === 'need_text' ? step : null;
  return (
    <div ref={top} tabIndex={-1} className={styles.step}>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) {
            setError(needed ? 'Paste the text of the job.' : 'Paste a link or a job post.');
            return;
          }
          read(text, needed?.link);
        }}
      >
        <Card data-edge>
          <CardBody className={styles.form}>
            {needed ? (
              <p className={styles.needs} role="status" data-testid="need-text">
                <Icon name="alert" size="sm" />
                <span>{needed.message}</span>
              </p>
            ) : null}
            <div className={styles.paste} data-long={needed ? '' : undefined}>
              <TextAreaField
                key={needed ? 'text' : 'any'}
                label={needed ? 'Text of the job' : 'Link to the job, or its whole text'}
                name="job"
                rows={needed ? 10 : 6}
                maxLength={PASTE_CHARS}
                value={text}
                disabled={pending}
                onChange={(event) => {
                  setText(event.target.value);
                  setError(null);
                }}
                error={error}
                hint={
                  needed ? (
                    'Select the whole job on the page, copy it and paste it here.'
                  ) : (
                    <>
                      <Wide>
                        From a careers page, a message or a post. For LinkedIn and Naukri, paste the
                        text: they do not let other services read their jobs.
                      </Wide>
                      <Short>LinkedIn or Naukri? Paste the text.</Short>
                    </>
                  )
                }
              />
            </div>
            {pending ? <Reading /> : null}
            <div className={`${styles.acts} ${styles.deskActs}`}>
              <Button type="submit" variant="primary" busy={pending}>
                Read the job
              </Button>
              {needed ? (
                <Button variant="ghost" onClick={startAgain} disabled={pending}>
                  Start again
                </Button>
              ) : null}
            </div>
          </CardBody>
        </Card>
        <ActionBar isPhoneOnly note="Only you see it.">
          {needed ? (
            <Button variant="quiet" onClick={startAgain} disabled={pending}>
              Start again
            </Button>
          ) : null}
          <Button type="submit" variant="primary" busy={pending}>
            Read the job
          </Button>
        </ActionBar>
      </form>
    </div>
  );
}

const Reading = () => (
  <p className={styles.small} role="status">
    Reading the job. This takes a few seconds.
  </p>
);

/** What is typed, as it will be shown. */
const payHint = (typed: string) => {
  const pay = readPay(typed);
  return pay ? `We read: ${moneyInWords(pay)}` : 'Such as 18 to 25 LPA.';
};

/** What is wrong with what was typed, before anything is sent. */
export function missingIn(job: JobDraft): Missing {
  const missing: Missing = {};
  if (job.title.trim().length < 2) missing.title = 'Add the job title.';
  if (job.company.trim().length < 2) missing.company = 'Add the company name.';
  if (job.pay.trim() && !readPay(job.pay)) {
    missing.pay =
      'Write it like “18 to 25 LPA”, “₹40,000 a month” or “AED 25,000 a month”, or leave it empty.';
  }
  if (job.description.trim().length < MIN_POSTING_CHARS) {
    missing.description = 'Add what the post says about the work.';
  }
  return missing;
}

function CheckJob({
  read,
  onStartAgain,
  onSaved,
}: {
  read: ReadDraft;
  onStartAgain: () => void;
  onSaved: (roleId: number) => void;
}) {
  const [job, setJob] = useState(read.draft);
  const [missing, setMissing] = useState<Missing>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const field = (name: keyof JobDraft) => ({
    name,
    value: job[name],
    error: missing[name],
    onChange: (event: { target: { value: string } }) => {
      setJob({ ...job, [name]: event.target.value });
      setMissing({ ...missing, [name]: undefined });
    },
  });
  const save = (event: FormEvent) => {
    event.preventDefault();
    const found = missingIn(job);
    setMissing(found);
    setError(null);
    const [first] = Object.keys(found);
    if (first) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    start(async () => {
      const result = await reach(() => addJobAction(job));
      if (result.ok) onSaved(result.roleId);
      else setError(result.error);
    });
  };
  return (
    <div className={styles.step}>
      <Cautions cautions={read.cautions} />
      <Card>
        <CardHeader
          title="Check what we read"
          subtitle="Correct anything that is wrong. An empty box is one we could not fill."
        />
        <CardBody>
          <form ref={form} className={styles.form} onSubmit={save} noValidate>
            {read.closedLine ? (
              <p className={styles.needs} data-testid="posting-closed">
                <Icon name="alert" size="sm" />
                <span>
                  The post says it may be closed: “{read.closedLine}” You can still add it.
                </span>
              </p>
            ) : null}
            {read.notes.map((note) => (
              <p key={note} className={styles.note}>
                <Icon name="info" size="sm" />
                <span>{note}</span>
              </p>
            ))}
            <Field label="Job title" maxLength={200} {...field('title')} />
            <div className={styles.pair}>
              <Field label="Company" maxLength={120} {...field('company')} />
              <Field
                label="Company website (optional)"
                maxLength={300}
                inputMode="url"
                hint="We read it to write your pitch."
                {...field('website')}
              />
            </div>
            <div className={styles.pair}>
              <Field
                label="Place"
                maxLength={400}
                hint="More than one? Put ; between them."
                {...field('places')}
              />
              <Field label="Pay" maxLength={80} hint={payHint(job.pay)} {...field('pay')} />
            </div>
            <div className={styles.pair}>
              <SelectField label="Office or remote" {...field('workMode')}>
                {Object.entries(WORK_MODES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <SelectField label="Kind of work" {...field('jobType')}>
                {Object.entries(JOB_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className={styles.post}>
              <TextAreaField
                label="The post"
                rows={10}
                maxLength={POSTING_CHARS}
                {...field('description')}
              />
            </div>
            <Problem error={error} />
            <div className={styles.acts}>
              <Button type="submit" variant="primary" busy={pending}>
                Add to my jobs
              </Button>
              <Button variant="ghost" onClick={onStartAgain} disabled={pending}>
                Start again
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
