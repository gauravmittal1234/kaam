'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { saveProfileAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import { Button, CompanyMark, Icon, ProgressStrip, useToast } from '@/components/ui';
import { LIMITS } from '../types';
import { AboutFields, JobFields, SchoolFields, SkillFields } from './ProfileFields';
import { period, when } from './review';
import {
  goToField,
  isBlankJob,
  isBlankSchool,
  useProfileDraft,
  type Job,
  type ProfileDraft,
  type School,
} from './use-profile-draft';
import styles from './guided.module.css';

const STEPS = [
  'Who are you?',
  'Where have you worked?',
  'What did you study?',
  'What are you good at?',
];

const datesOf = (job: Job) =>
  period(
    when(Number(job.startYear) || null, Number(job.startMonth) || null),
    when(Number(job.endYear) || null, Number(job.endMonth) || null),
    job.isCurrent,
  );

/** A profile without a resume: one question at a time, and the resume it makes beside it. */
export function GuidedProfile({ name }: { name: string }) {
  const router = useRouter();
  const toast = useToast();
  const draft = useProfileDraft({ fullName: name, experience: [], education: [], skills: [] }, {});
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(0);
  // A new question takes the keyboard and is read out.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    title.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const isLast = step === STEPS.length - 1;
  const isEmpty = [
    false,
    draft.jobs.every(isBlankJob),
    draft.schools.every(isBlankSchool),
    draft.skills.length === 0,
  ][step];

  function next() {
    // What was opened and left empty is not asked about.
    draft.jobs.filter(isBlankJob).forEach((job) => draft.removeJob(job.uid));
    draft.schools.filter(isBlankSchool).forEach((school) => draft.removeSchool(school.uid));
    const trouble = isEmpty ? null : draft.findTrouble();
    setError(trouble?.text ?? null);
    if (trouble) {
      if (trouble.entry) setOpen(trouble.entry);
      goToField(trouble.target);
      return;
    }
    setOpen(null);
    if (!isLast) {
      setStep(step + 1);
      return;
    }
    start(async () => {
      const result = await reach(() => saveProfileAction(draft.build(), null));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast('Profile saved.');
      router.push(result.next);
      router.refresh();
    });
  }

  const openJob = draft.jobs.find((job) => job.uid === open);
  const openSchool = draft.schools.find((school) => school.uid === open);
  return (
    <div className={styles.page}>
      <form
        className={styles.ask}
        noValidate
        onChange={() => setError(null)}
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        <ProgressStrip
          label={`Step ${step + 1} of ${STEPS.length}`}
          value={step + 1}
          of={STEPS.length}
          isLabelShown
        />
        <div key={step} className={styles.question} data-moved={step > 0 || undefined}>
          {step === 0 ? <p className={styles.kicker}>Fill in your profile</p> : null}
          <h1 ref={title} tabIndex={-1}>
            {STEPS[step]}
          </h1>

          {step === 0 ? <AboutFields draft={draft} isShort /> : null}
          {step === 1 ? (
            <>
              {draft.jobs.map((job, index) =>
                job === openJob ? (
                  <div key={job.uid} className={styles.now}>
                    <JobFields draft={draft} job={job} at={index + 1} />
                  </div>
                ) : (
                  <Done
                    key={job.uid}
                    what={`job ${index + 1}`}
                    title={job.title || 'No job title yet'}
                    about={[job.company, datesOf(job)].filter(Boolean).join(' · ')}
                    mark={job.company || '?'}
                    onEdit={() => setOpen(job.uid)}
                    onRemove={() => draft.removeJob(job.uid)}
                  />
                ),
              )}
              {draft.jobs.length < LIMITS.experience ? (
                <Button
                  onClick={() => {
                    const added = draft.addJob();
                    setOpen(added);
                    goToField(`pf-${added}-first`);
                  }}
                >
                  <Icon name="plus" size="sm" />
                  {draft.jobs.length === 0 ? 'Add a job' : 'Add another job'}
                </Button>
              ) : null}
              {draft.jobs.length === 0 ? (
                <p className={styles.hint}>Start with the one you have now, or had last.</p>
              ) : null}
            </>
          ) : null}
          {step === 2 ? (
            <>
              {draft.schools.map((school, index) =>
                school === openSchool ? (
                  <div key={school.uid} className={styles.now}>
                    <SchoolFields draft={draft} school={school} />
                  </div>
                ) : (
                  <Done
                    key={school.uid}
                    what={`education ${index + 1}`}
                    title={school.institution || 'No school or college yet'}
                    about={studied(school)}
                    mark={school.institution || '?'}
                    onEdit={() => setOpen(school.uid)}
                    onRemove={() => draft.removeSchool(school.uid)}
                  />
                ),
              )}
              {draft.schools.length < LIMITS.education ? (
                <Button
                  onClick={() => {
                    const added = draft.addSchool();
                    setOpen(added);
                    goToField(`pf-${added}-first`);
                  }}
                >
                  <Icon name="plus" size="sm" />
                  {draft.schools.length === 0 ? 'Add education' : 'Add another'}
                </Button>
              ) : null}
            </>
          ) : null}
          {isLast ? (
            <>
              <SkillFields draft={draft} />
              <p className={styles.hint}>Several at once, with commas between them.</p>
            </>
          ) : null}
        </div>
        <div className={styles.foot} data-action-bar>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          {step > 0 ? (
            <Button variant="ghost" disabled={pending} onClick={() => setStep(step - 1)}>
              Back
            </Button>
          ) : null}
          <Button type="submit" variant="primary" busy={pending} className={styles.next}>
            {isLast ? (pending ? 'Saving' : 'Save profile') : isEmpty ? 'Skip' : 'Next'}
          </Button>
        </div>
      </form>
      <Preview draft={draft} step={step} />
    </div>
  );
}

const studied = (school: School) =>
  [
    [school.degree, school.fieldOfStudy].filter(Boolean).join(', '),
    period(school.startYear || null, school.endYear || null, false),
  ]
    .filter(Boolean)
    .join(' · ');

/** A job or school already told: one row, to open again. */
function Done({
  what,
  title,
  about,
  mark,
  onEdit,
  onRemove,
}: {
  what: string;
  title: string;
  about: string;
  mark: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.done}>
      <CompanyMark name={mark} />
      <div>
        <b>{title}</b>
        <p>{about}</p>
      </div>
      <Button variant="ghost" size="sm" aria-label={`Edit ${what}`} onClick={onEdit}>
        Edit
      </Button>
      <Button variant="ghost" size="sm" iconOnly aria-label={`Remove ${what}`} onClick={onRemove}>
        <Icon name="trash" size="sm" />
      </Button>
    </div>
  );
}

/** The resume so far. What is not told yet is a grey line, never an example. */
function Preview({ draft, step }: { draft: ProfileDraft; step: number }) {
  const { about, jobs, schools, skills } = draft;
  const blank = (count: number) => (
    <span className={styles.blank} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} />
      ))}
    </span>
  );
  const told = jobs.filter((job) => !isBlankJob(job));
  const taught = schools.filter((school) => !isBlankSchool(school));
  return (
    <aside className={styles.preview} aria-label="Your resume so far">
      <div className={styles.sheet}>
        <header data-now={step === 0 || undefined}>
          {about.fullName.trim() ? <p className={styles.name}>{about.fullName}</p> : blank(1)}
          {about.headline.trim() || about.location.trim() ? (
            <p>{[about.headline, about.location].filter((it) => it.trim()).join(' · ')}</p>
          ) : (
            blank(1)
          )}
        </header>
        <section data-now={step === 1 || undefined}>
          <h2>Experience</h2>
          {told.length === 0
            ? blank(3)
            : told.map((job) => (
                <div key={job.uid} className={styles.item}>
                  <p>
                    <b>{job.title || 'Job title'}</b>
                    <span>{datesOf(job)}</span>
                  </p>
                  <p>{[job.company, job.location].filter(Boolean).join(', ')}</p>
                  <ul>
                    {job.highlights
                      .filter((line) => line.text.trim())
                      .map((line) => (
                        <li key={line.uid}>{line.text}</li>
                      ))}
                  </ul>
                </div>
              ))}
        </section>
        <section data-now={step === 2 || undefined}>
          <h2>Education</h2>
          {taught.length === 0
            ? blank(2)
            : taught.map((school) => (
                <div key={school.uid} className={styles.item}>
                  <p>
                    <b>{school.institution}</b>
                  </p>
                  <p>{studied(school)}</p>
                </div>
              ))}
        </section>
        <section data-now={step === 3 || undefined}>
          <h2>Skills</h2>
          {skills.length === 0 ? blank(1) : <p>{skills.map((skill) => skill.name).join(', ')}</p>}
        </section>
      </div>
    </aside>
  );
}
