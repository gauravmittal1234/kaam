'use client';

import { useState } from 'react';
import { Button, Field, Icon, TextAreaField } from '@/components/ui';
import { LIMITS } from '../types';
import { MonthField, RemoveButton, Source, YearField } from './FormParts';
import { FIELD } from './review';
import { goToField, type Job, type ProfileDraft, type School } from './use-profile-draft';
import styles from './form.module.css';

/** The fields of each part of a profile. Where they stand is up to the screen. */

/** Where a line came from, with the question when its place was not found. */
function From({ draft, item }: { draft: ProfileDraft; item: string | null }) {
  if (item === null) return null;
  return (
    <Source
      quote={draft.sources[item]}
      isAgreed={draft.agreed.has(item)}
      onAgree={() => draft.agree(item)}
    />
  );
}

export function AboutFields({ draft, isShort }: { draft: ProfileDraft; isShort?: boolean }) {
  const { about, patchAbout, isUnsure } = draft;
  const doubt = (ref: string) => (isUnsure(ref) ? <From draft={draft} item={ref} /> : null);
  return (
    <div className={styles.stackFields}>
      <div>
        <Field
          id={FIELD.name}
          error={draft.errorAt(FIELD.name)}
          label="Full name"
          name="fullName"
          value={about.fullName}
          onChange={(event) => patchAbout({ fullName: event.target.value })}
          autoComplete="name"
          maxLength={120}
          required
        />
        {doubt('fullName')}
      </div>
      <div>
        <Field
          id={FIELD.headline}
          label="Headline"
          name="headline"
          value={about.headline}
          onChange={(event) => patchAbout({ headline: event.target.value })}
          maxLength={200}
          placeholder="Your current role, in a few words"
        />
        {doubt('headline')}
      </div>
      <div>
        <Field
          id={FIELD.location}
          label="Location"
          name="location"
          value={about.location}
          onChange={(event) => patchAbout({ location: event.target.value })}
          maxLength={120}
          placeholder="City"
        />
        {doubt('location')}
      </div>
      {isShort ? null : (
        <div>
          <TextAreaField
            id={FIELD.summary}
            label="Summary"
            name="summary"
            value={about.summary}
            onChange={(event) => patchAbout({ summary: event.target.value })}
            maxLength={2000}
            rows={4}
          />
          {doubt('summary')}
        </div>
      )}
    </div>
  );
}

export function JobFields({ draft, job, at }: { draft: ProfileDraft; job: Job; at: number }) {
  const patch = (change: Partial<Job>) => draft.patchJob(job.uid, change);
  const lineId = (uid: string) => `pf-${uid}`;
  return (
    <div className={styles.stackFields}>
      <div className={styles.grid2}>
        <Field
          id={FIELD.of(job.uid, 'first')}
          error={draft.errorAt(FIELD.of(job.uid, 'first'))}
          label="Company"
          name={`company-${job.uid}`}
          value={job.company}
          onChange={(event) => patch({ company: event.target.value })}
          maxLength={200}
          autoComplete="off"
        />
        <Field
          id={FIELD.of(job.uid, 'title')}
          error={draft.errorAt(FIELD.of(job.uid, 'title'))}
          label="Job title"
          name={`title-${job.uid}`}
          value={job.title}
          onChange={(event) => patch({ title: event.target.value })}
          maxLength={200}
          autoComplete="off"
        />
        <div>
          <span className={styles.groupLabel}>Started</span>
          <div className={styles.datePair}>
            <MonthField
              label={`Job ${at} start month`}
              name={`startMonth-${job.uid}`}
              value={job.startMonth}
              onChange={(value) => patch({ startMonth: value })}
            />
            <YearField
              id={FIELD.of(job.uid, 'start')}
              error={draft.errorAt(FIELD.of(job.uid, 'start'))}
              label={`Job ${at} start year`}
              name={`startYear-${job.uid}`}
              hideLabel
              value={job.startYear}
              onChange={(value) => patch({ startYear: value })}
            />
          </div>
        </div>
        <div>
          <span className={styles.groupLabel}>Ended</span>
          <div className={styles.datePair}>
            <MonthField
              label={`Job ${at} end month`}
              name={`endMonth-${job.uid}`}
              value={job.isCurrent ? '' : job.endMonth}
              onChange={(value) => patch({ endMonth: value })}
              disabled={job.isCurrent}
            />
            <YearField
              id={FIELD.of(job.uid, 'end')}
              error={draft.errorAt(FIELD.of(job.uid, 'end'))}
              label={`Job ${at} end year`}
              name={`endYear-${job.uid}`}
              hideLabel
              value={job.isCurrent ? '' : job.endYear}
              onChange={(value) => patch({ endYear: value })}
              disabled={job.isCurrent}
            />
          </div>
        </div>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={job.isCurrent}
          onChange={(event) => patch({ isCurrent: event.target.checked })}
        />
        I work here now
      </label>
      <Field
        label="Location"
        name={`location-${job.uid}`}
        value={job.location}
        onChange={(event) => patch({ location: event.target.value })}
        maxLength={120}
      />
      <From draft={draft} item={job.ref} />

      <div className={styles.highlights}>
        <span className={styles.groupLabel}>What you did there</span>
        {job.highlights.map((line, index) => (
          <div key={line.uid}>
            <div className={styles.lineRow}>
              <TextAreaField
                id={lineId(line.uid)}
                label={`Job ${at}, highlight ${index + 1}`}
                hideLabel
                name={`highlight-${line.uid}`}
                value={line.text}
                onChange={(event) => draft.patchLine(job.uid, line.uid, event.target.value)}
                placeholder="What changed because of you, with a number if you have one"
                maxLength={600}
                rows={2}
              />
              <RemoveButton
                label={`Remove highlight ${index + 1} of job ${at}`}
                onClick={() => draft.removeLine(job.uid, line.uid)}
              />
            </div>
            <From draft={draft} item={line.ref} />
          </div>
        ))}
        {job.highlights.length < LIMITS.highlightsPerEntry ? (
          <Button
            variant="ghost"
            size="sm"
            className={styles.start}
            onClick={() => goToField(lineId(draft.addLine(job.uid)))}
          >
            <Icon name="plus" size="sm" />
            Add a highlight
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function SchoolFields({ draft, school }: { draft: ProfileDraft; school: School }) {
  const patch = (change: Partial<School>) => draft.patchSchool(school.uid, change);
  return (
    <div className={styles.stackFields}>
      <div className={styles.grid2}>
        <div className={styles.wide}>
          <Field
            id={FIELD.of(school.uid, 'first')}
            error={draft.errorAt(FIELD.of(school.uid, 'first'))}
            label="School or college"
            name={`institution-${school.uid}`}
            value={school.institution}
            onChange={(event) => patch({ institution: event.target.value })}
            maxLength={200}
          />
        </div>
        <Field
          label="Degree"
          name={`degree-${school.uid}`}
          value={school.degree}
          onChange={(event) => patch({ degree: event.target.value })}
          maxLength={200}
        />
        <Field
          label="Field of study"
          name={`field-${school.uid}`}
          value={school.fieldOfStudy}
          onChange={(event) => patch({ fieldOfStudy: event.target.value })}
          maxLength={200}
        />
        <YearField
          id={FIELD.of(school.uid, 'start')}
          error={draft.errorAt(FIELD.of(school.uid, 'start'))}
          label="Start year"
          name={`eduStart-${school.uid}`}
          value={school.startYear}
          onChange={(value) => patch({ startYear: value })}
        />
        <YearField
          id={FIELD.of(school.uid, 'end')}
          error={draft.errorAt(FIELD.of(school.uid, 'end'))}
          label="End year"
          name={`eduEnd-${school.uid}`}
          value={school.endYear}
          onChange={(value) => patch({ endYear: value })}
        />
      </div>
      <From draft={draft} item={school.ref} />
    </div>
  );
}

export function SkillFields({ draft }: { draft: ProfileDraft }) {
  const { skills, sources, isUnsure } = draft;
  const [typed, setTyped] = useState('');
  const add = () => {
    draft.addSkills(typed);
    setTyped('');
  };
  // Skills usually share one resume line, so each distinct line is shown once.
  const quotes = new Map<string, string[]>();
  for (const skill of skills) {
    const quote = skill.ref ? sources[skill.ref] : undefined;
    if (quote) quotes.set(quote, [...(quotes.get(quote) ?? []), skill.name]);
  }
  return (
    <div className={styles.stackFields}>
      {skills.length > 0 ? (
        <ul className={styles.chips} aria-label="Skills" role="list">
          {skills.map((skill) => (
            <li
              key={skill.uid}
              className={styles.tag}
              data-unsure={isUnsure(skill.ref) || undefined}
            >
              <span>{skill.name}</span>
              <button
                type="button"
                aria-label={`Remove skill ${skill.name}`}
                onClick={() => draft.removeSkill(skill.uid)}
              >
                <Icon name="x" size="sm" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {skills.some((skill) => isUnsure(skill.ref)) ? (
        <p className={styles.unsure}>
          <Icon name="alert" size="sm" />
          <span>
            The marked skills are not in your resume word for word. Keep them only if they are true.
          </span>
          <button type="button" onClick={() => draft.agree(...skills.map((skill) => skill.ref))}>
            They are true
          </button>
        </p>
      ) : null}
      {skills.length < LIMITS.skills ? (
        <div className={styles.addRow}>
          <Field
            id={FIELD.skill}
            label="Add a skill"
            name="newSkill"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !typed.trim()) return;
              event.preventDefault();
              add();
            }}
            maxLength={400}
            autoComplete="off"
          />
          <Button onClick={add}>Add</Button>
        </div>
      ) : null}
      {quotes.size > 0 ? (
        <details className={styles.quotes}>
          <summary>From your resume</summary>
          <ul>
            {[...quotes].map(([quote, names]) => (
              <li key={quote}>
                “{quote}” <span>({names.join(', ')})</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
