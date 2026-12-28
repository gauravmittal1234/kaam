'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type ReactNode } from 'react';
import { confirmSpokenAction, dropSpokenAction } from '@/app/actions/spoken';
import { ConfirmButton, reach } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  PageHeader,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { AskNumber } from '@/modules/resumes/components';
import {
  countChoices,
  intoId,
  keepRest,
  knownAlready,
  sameThere,
  startChoices,
  toConfirmed,
  type AboutId,
  type Choices,
  type JobChoice,
  type Known,
  type LineChoice,
  type StudyChoice,
  type Verdict,
} from '../choices';
import { questionOf } from '../questions';
import type { HeardAnswer, Said, SpokenDraft } from '../types';
import styles from './check.module.css';
import { Transcript } from './Transcript';

const ABOUT: Record<AboutId, string> = {
  headline: 'Headline',
  location: 'Where you are',
  next: 'What you want next',
};
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
/** The list with one of its things changed. */
const edit = <T extends { id: string }>(list: T[], id: string, change: Partial<T>): T[] =>
  list.map((it) => (it.id === id ? { ...it, ...change } : it));

const datesOf = (job: JobChoice) => {
  const when = (year: string, month: number | null) =>
    year ? [month ? MONTHS[month - 1] : null, year].filter(Boolean).join(' ') : '';
  const start = when(job.startYear, job.startMonth);
  const end = job.isCurrent ? 'now' : when(job.endYear, job.endMonth);
  return [start, end].filter(Boolean).join(' to ');
};

/** Every line made of the answers, beside the words said. Nothing is added until the last button. */
export function CheckSpoken({
  draft,
  answers,
  known,
  name,
}: {
  draft: SpokenDraft;
  answers: HeardAnswer[];
  /** The profile as it is now; null when there is none yet. */
  known: Known | null;
  name: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [choices, setChoices] = useState<Choices>(() => startChoices(draft, known, name));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { kept, open, homeless } = countChoices(choices);
  const there = knownAlready(draft, known);
  const unheard = answers.filter((answer) => answer.isSpoken && answer.text === null);

  function change(next: (before: Choices) => Choices) {
    setError(null);
    setChoices(next);
  }
  const setJob = (id: string, part: Partial<JobChoice>) =>
    change((all) => ({ ...all, jobs: edit(all.jobs, id, part) }));
  const setLine = (jobId: string, id: string, part: Partial<LineChoice>) =>
    change((all) => ({
      ...all,
      jobs: all.jobs.map((job) =>
        job.id === jobId ? { ...job, lines: edit(job.lines, id, part) } : job,
      ),
    }));

  function save() {
    const outcome = toConfirmed(choices, known);
    if (!outcome.ok) {
      setError(outcome.error);
      const target = document.getElementById(outcome.target);
      target?.focus();
      target?.scrollIntoView({ block: 'center' });
      return;
    }
    start(async () => {
      const result = await reach(() => confirmSpokenAction(outcome.confirmed));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast(known ? 'Added to your profile.' : 'Your profile is ready.');
      router.push(result.next);
      router.refresh();
    });
  }

  const places = [
    ...(known?.jobs ?? []).map((job) => ({
      value: intoId(job.id),
      label: `${job.title}, ${job.company}`,
    })),
    ...choices.jobs
      .filter((job) => job.into === null)
      .map((job) => ({
        value: job.id,
        label: [job.title || 'New job', job.company].filter(Boolean).join(', '),
      })),
  ];

  return (
    <div className={styles.page}>
      <PageHeader
        title="Check what we wrote"
        subtitle="Keep what is right, change what is not. Only what you keep goes on your profile."
      />
      {unheard.length > 0 ? (
        <p className={styles.unheard}>
          <Icon name="alert" size="sm" />
          We could not hear your answer to{' '}
          {unheard.map(({ question }) => `“${questionOf(question).ask}”`).join(' and ')} You can add
          that by hand later.
        </p>
      ) : null}

      {!known || choices.about.length > 0 ? (
        <Card>
          <CardHeader title="About you" />
          <CardBody className={styles.rows}>
            {known ? null : (
              <Field
                id="tell-name"
                label="Your name"
                name="fullName"
                autoComplete="name"
                maxLength={120}
                className={styles.name}
                value={choices.fullName}
                onChange={(event) => change((all) => ({ ...all, fullName: event.target.value }))}
              />
            )}
            {choices.about.map((it) => (
              <Row
                key={it.id}
                id={it.id}
                label={ABOUT[it.id]}
                text={it.text}
                said={it.said}
                verdict={it.verdict}
                onChange={(part) =>
                  change((all) => ({ ...all, about: edit(all.about, it.id, part) }))
                }
                note={
                  it.id === 'next' && known
                    ? 'Goes at the end of your summary. The rest of it stays.'
                    : null
                }
              />
            ))}
          </CardBody>
        </Card>
      ) : null}

      {choices.jobs.map((job) => (
        <JobCard
          key={job.id}
          job={job}
          known={known}
          onJob={(part) => setJob(job.id, part)}
          onLine={(id, part) => setLine(job.id, id, part)}
        />
      ))}

      {choices.loose.length > 0 ? (
        <Card>
          <CardHeader title="Which job was this?" subtitle="You did not say, so we ask." />
          <CardBody className={styles.rows}>
            {choices.loose.map((line) => (
              <Row
                key={line.id}
                id={line.id}
                text={line.text}
                said={line.said}
                verdict={line.verdict}
                note={line.isOwnWords ? OWN_WORDS : null}
                onChange={(part) =>
                  change((all) => ({ ...all, loose: edit(all.loose, line.id, part) }))
                }
              >
                <SelectField
                  id={`${line.id}-goes`}
                  label="Goes under"
                  name={`${line.id}-goes`}
                  className={styles.goes}
                  value={line.goes}
                  onChange={(event) => {
                    const goes = event.target.value;
                    change((all) => ({ ...all, loose: edit(all.loose, line.id, { goes }) }));
                  }}
                >
                  <option value="">Choose a job</option>
                  {places.map((place) => (
                    <option key={place.value} value={place.value}>
                      {place.label}
                    </option>
                  ))}
                </SelectField>
              </Row>
            ))}
          </CardBody>
        </Card>
      ) : null}

      {choices.studies.length > 0 ? (
        <Card>
          <CardHeader title="Education" />
          <CardBody className={styles.rows}>
            {choices.studies.map((study) => (
              <StudyRow
                key={study.id}
                study={study}
                onChange={(part) =>
                  change((all) => ({ ...all, studies: edit(all.studies, study.id, part) }))
                }
              />
            ))}
          </CardBody>
        </Card>
      ) : null}

      {choices.skills.length > 0 ? (
        <Card>
          <CardHeader title="Skills" subtitle="Press the ones to keep." />
          <CardBody className={styles.rows}>
            {[...new Set(choices.skills.map((skill) => skill.said.quote))].map((quote) => {
              const group = choices.skills.filter((skill) => skill.said.quote === quote);
              return (
                <div key={quote} className={styles.row}>
                  <div className={styles.skills}>
                    {group.map((skill) => (
                      <button
                        key={skill.id}
                        type="button"
                        className={styles.skill}
                        aria-pressed={skill.verdict === true}
                        onClick={() =>
                          change((all) => ({
                            ...all,
                            skills: edit(all.skills, skill.id, { verdict: !skill.verdict }),
                          }))
                        }
                      >
                        <Icon name={skill.verdict ? 'check' : 'plus'} size="sm" />
                        {skill.name}
                      </button>
                    ))}
                  </div>
                  <YouSaid said={group[0]!.said} />
                </div>
              );
            })}
          </CardBody>
        </Card>
      ) : null}

      {there.length > 0 ? (
        <p className={styles.there}>
          <Icon name="check" size="sm" /> On your profile already: {there.join(', ')}.
        </p>
      ) : null}
      <Transcript answers={answers} />
      <div className={styles.discard}>
        <ConfirmButton
          label="Throw all of this away"
          variant="ghost"
          title="Throw it away?"
          question="These lines and what you said are erased. Your profile stays as it is."
          confirmLabel="Throw it away"
          isDestructive
          action={async () => {
            const result = await dropSpokenAction();
            if (result.ok) router.push(known ? '/profile' : '/onboarding');
            return result;
          }}
        />
      </div>

      <ActionBar
        note={
          error ? (
            <span role="alert" className={styles.error}>
              {error}
            </span>
          ) : open > 0 && open === homeless ? (
            homeless === 1 ? (
              'One line still needs a job. Without one it is left out.'
            ) : (
              `${homeless} lines still need a job. Without one they are left out.`
            )
          ) : open > 0 ? (
            `${open} not decided yet. ${open === 1 ? 'It is' : 'They are'} left out.`
          ) : (
            'What you said is deleted when you add these.'
          )
        }
      >
        {open > homeless ? (
          <Button disabled={pending} onClick={() => change(keepRest)}>
            {kept > 0 ? 'Keep the rest' : 'Keep all'}
          </Button>
        ) : null}
        <Button variant="primary" busy={pending} disabled={kept === 0} onClick={save}>
          {pending ? 'Adding' : kept === 0 ? 'Add to my profile' : `Add ${kept} to my profile`}
        </Button>
      </ActionBar>
    </div>
  );
}

const OWN_WORDS =
  'These are your own words. Our version had a number you did not say, so we left it out.';

function YouSaid({ said }: { said: Said }) {
  return (
    <figure className={styles.said}>
      <figcaption>You said</figcaption>
      <blockquote>“{said.quote}”</blockquote>
    </figure>
  );
}

/** Keep, edit or leave out: the same three for everything on the screen. */
function Verdicts({
  verdict,
  isThere = false,
  about,
  onVerdict,
  onEdit,
}: {
  verdict: Verdict;
  /** The profile says it already, so it starts as left out. */
  isThere?: boolean;
  /** What the buttons are about, for a screen reader. */
  about: string;
  onVerdict: (verdict: Verdict) => void;
  onEdit: () => void;
}) {
  if (verdict === false) {
    return (
      <div className={styles.verdicts}>
        <span className={styles.out}>{isThere ? 'On your profile already' : 'Left out'}</span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Bring it back: ${about}`}
          onClick={() => onVerdict(null)}
        >
          {isThere ? 'Add it anyway' : 'Bring it back'}
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.verdicts}>
      <button
        type="button"
        className={styles.keep}
        aria-pressed={verdict === true}
        aria-label={`Keep: ${about}`}
        onClick={() => onVerdict(verdict === true ? null : true)}
      >
        {verdict ? <Icon name="check" size="sm" /> : null}
        {verdict ? 'Kept' : 'Keep'}
      </button>
      <Button size="sm" variant="ghost" aria-label={`Edit: ${about}`} onClick={onEdit}>
        Edit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Leave out: ${about}`}
        onClick={() => onVerdict(false)}
      >
        Leave out
      </Button>
    </div>
  );
}

/** One line: ours at the left, theirs at the right, and what to do with it. */
function Row({
  id,
  label,
  text,
  said,
  verdict,
  note,
  isThere,
  jobTitle,
  onChange,
  children,
}: {
  id: string;
  label?: string;
  text: string;
  said: Said;
  verdict: Verdict;
  note?: ReactNode;
  isThere?: boolean;
  /** Given for a line of a job: then a missing number is asked for. */
  jobTitle?: string;
  onChange: (part: { text?: string; verdict?: Verdict }) => void;
  children?: ReactNode;
}) {
  const [isEditing, setEditing] = useState(false);
  return (
    <div
      className={styles.row}
      data-verdict={verdict === null ? 'open' : verdict ? 'kept' : 'out'}
      data-there={isThere || undefined}
    >
      <div className={styles.ours}>
        {label ? <p className={styles.label}>{label}</p> : null}
        {isEditing ? (
          <form
            className={styles.edit}
            onSubmit={(event) => {
              event.preventDefault();
              setEditing(false);
              onChange({ verdict: text.trim() ? true : false });
            }}
          >
            <TextAreaField
              id={id}
              label="Your line"
              hideLabel
              name={id}
              rows={2}
              maxLength={600}
              autoFocus
              value={text}
              onChange={(event) => onChange({ text: event.target.value })}
            />
            <Button type="submit" size="sm" variant="quiet">
              Keep this
            </Button>
          </form>
        ) : (
          <>
            <p id={id} tabIndex={-1} className={styles.text}>
              {text}
            </p>
            {note && verdict !== false ? <p className={styles.note}>{note}</p> : null}
            {children}
            {jobTitle !== undefined && verdict !== false ? (
              <AskNumber
                text={text}
                jobTitle={jobTitle || null}
                onUse={(next) => onChange({ text: next, verdict: true })}
              />
            ) : null}
            <Verdicts
              verdict={verdict}
              isThere={isThere}
              about={text}
              onVerdict={(next) => onChange({ verdict: next })}
              onEdit={() => setEditing(true)}
            />
          </>
        )}
      </div>
      <YouSaid said={said} />
    </div>
  );
}

function JobCard({
  job,
  known,
  onJob,
  onLine,
}: {
  job: JobChoice;
  known: Known | null;
  onJob: (part: Partial<JobChoice>) => void;
  onLine: (id: string, part: Partial<LineChoice>) => void;
}) {
  const [isEditing, setEditing] = useState(!job.company || !job.title);
  const existing = known?.jobs.find((it) => it.id === job.into);
  const heading = existing
    ? `${existing.title}, ${existing.company}`
    : [job.title, job.company].filter(Boolean).join(', ') || 'A job you did not name';
  const isOut = !existing && job.verdict === false;
  return (
    <Card>
      <CardHeader
        title={
          existing
            ? heading
            : !job.said
              ? 'A job you did not name'
              : job.isCurrent
                ? 'Your job now'
                : 'An earlier job'
        }
        subtitle={
          existing
            ? 'On your profile already. These lines are added to it.'
            : known
              ? 'New on your profile'
              : undefined
        }
      />
      <CardBody className={styles.rows}>
        {known && known.jobs.length > 0 ? (
          <SelectField
            label="Goes under"
            name={`${job.id}-into`}
            className={styles.goes}
            value={job.into ?? ''}
            onChange={(event) => onJob({ into: Number(event.target.value) || null })}
          >
            <option value="">A new job</option>
            {known.jobs.map((it) => (
              <option key={it.id} value={it.id}>
                {it.title}, {it.company}
              </option>
            ))}
          </SelectField>
        ) : null}
        {existing && existing.lines.length > 0 ? (
          <details className={styles.now}>
            <summary>
              {existing.lines.length === 1 ? 'The line' : `The ${existing.lines.length} lines`}{' '}
              there now
            </summary>
            <ul>
              {existing.lines.map((line, at) => (
                <li key={at}>{line}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {existing ? null : (
          <div
            className={styles.row}
            data-verdict={job.verdict === null ? 'open' : job.verdict ? 'kept' : 'out'}
          >
            <div className={styles.ours}>
              {isEditing && !isOut ? (
                <JobFields job={job} onJob={onJob} />
              ) : (
                <p className={styles.text}>
                  {heading}
                  <small>
                    {datesOf(job) || 'You did not say the years. Add them if you like.'}
                  </small>
                </p>
              )}
              <Verdicts
                verdict={job.verdict}
                about={heading}
                onVerdict={(verdict) => {
                  onJob({
                    verdict,
                    // Without the job its lines have nowhere to stand.
                    ...(verdict === false
                      ? { lines: job.lines.map((line) => ({ ...line, verdict: false })) }
                      : {}),
                  });
                  if (verdict && job.company && job.title) setEditing(false);
                }}
                onEdit={() => setEditing(true)}
              />
            </div>
            {job.said ? <YouSaid said={job.said} /> : null}
          </div>
        )}
        {isOut
          ? null
          : job.lines.map((line) => {
              const same = sameThere(line.text, job.into, known);
              return (
                <Row
                  key={line.id}
                  id={line.id}
                  text={line.text}
                  said={line.said}
                  verdict={line.verdict}
                  jobTitle={existing?.title ?? job.title}
                  note={line.isOwnWords ? OWN_WORDS : null}
                  isThere={same !== null}
                  onChange={(part) => onLine(line.id, part)}
                />
              );
            })}
      </CardBody>
    </Card>
  );
}

const digits = (value: string) => value.replace(/\D/g, '').slice(0, 4);

function JobFields({ job, onJob }: { job: JobChoice; onJob: (part: Partial<JobChoice>) => void }) {
  return (
    <div className={styles.fields}>
      <Field
        id={`${job.id}-title`}
        label="Job title"
        name={`${job.id}-title`}
        maxLength={200}
        value={job.title}
        onChange={(event) => onJob({ title: event.target.value })}
      />
      <Field
        id={`${job.id}-company`}
        label="Company"
        name={`${job.id}-company`}
        maxLength={200}
        value={job.company}
        onChange={(event) => onJob({ company: event.target.value })}
      />
      <Field
        id={`${job.id}-start`}
        label="From, year"
        name={`${job.id}-start`}
        inputMode="numeric"
        value={job.startYear}
        onChange={(event) => onJob({ startYear: digits(event.target.value), startMonth: null })}
      />
      <Field
        id={`${job.id}-end`}
        label="To, year"
        name={`${job.id}-end`}
        inputMode="numeric"
        disabled={job.isCurrent}
        value={job.isCurrent ? '' : job.endYear}
        onChange={(event) => onJob({ endYear: digits(event.target.value), endMonth: null })}
      />
      <label className={styles.current}>
        <input
          type="checkbox"
          checked={job.isCurrent}
          onChange={(event) => onJob({ isCurrent: event.target.checked })}
        />
        I work here now
      </label>
    </div>
  );
}

function StudyRow({
  study,
  onChange,
}: {
  study: StudyChoice;
  onChange: (part: Partial<StudyChoice>) => void;
}) {
  const [isEditing, setEditing] = useState(!study.institution);
  const title = [study.degree, study.fieldOfStudy].filter(Boolean).join(', ');
  const years = [study.startYear, study.endYear].filter(Boolean).join(' to ');
  const field = (part: 'institution' | 'degree' | 'fieldOfStudy', label: string) => (
    <Field
      id={`${study.id}-${part}`}
      label={label}
      name={`${study.id}-${part}`}
      maxLength={200}
      value={study[part]}
      onChange={(event) => onChange({ [part]: event.target.value })}
    />
  );
  const year = (part: 'startYear' | 'endYear', label: string, id: string) => (
    <Field
      id={`${study.id}-${id}`}
      label={label}
      name={`${study.id}-${id}`}
      inputMode="numeric"
      value={study[part]}
      onChange={(event) => onChange({ [part]: digits(event.target.value) })}
    />
  );
  return (
    <div
      className={styles.row}
      data-verdict={study.verdict === null ? 'open' : study.verdict ? 'kept' : 'out'}
    >
      <div className={styles.ours}>
        {isEditing && study.verdict !== false ? (
          <div className={styles.fields}>
            {field('institution', 'School or college')}
            {field('degree', 'Degree')}
            {field('fieldOfStudy', 'Field of study')}
            {year('endYear', 'Finished, year', 'end')}
          </div>
        ) : (
          <p className={styles.text}>
            {study.institution || title}
            <small>{[study.institution ? title : '', years].filter(Boolean).join(' · ')}</small>
          </p>
        )}
        <Verdicts
          verdict={study.verdict}
          about={study.institution || title}
          onVerdict={(verdict) => {
            onChange({ verdict });
            if (verdict && study.institution) setEditing(false);
          }}
          onEdit={() => setEditing(true)}
        />
      </div>
      <YouSaid said={study.said} />
    </div>
  );
}
