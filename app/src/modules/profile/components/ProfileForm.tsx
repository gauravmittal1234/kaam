'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition, type ReactNode } from 'react';
import { saveProfileAction } from '@/app/actions/profile';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Field,
  Icon,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { LIMITS, type ProfileInput } from '../types';
import styles from './profile.module.css';

/**
 * The one form used to check a profile read from a resume, to type one in by hand,
 * and to edit a confirmed one. Nothing is saved until the candidate presses the button.
 */

export type ProfileFormMode = 'confirm' | 'manual' | 'edit';

export interface ProfileFormProps {
  mode: ProfileFormMode;
  initial: ProfileInput;
  /**
   * The resume text each item was read from, by item reference. A string is the
   * quote; null means the item came from the resume but its place could not be found.
   */
  sources: Record<string, string | null>;
  /** The resume being confirmed (confirm mode only). */
  resumeFileId: number | null;
}

interface Highlight {
  uid: string;
  ref: string | null;
  text: string;
}
interface Experience {
  uid: string;
  ref: string | null;
  company: string;
  title: string;
  location: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  isCurrent: boolean;
  highlights: Highlight[];
}
interface Education {
  uid: string;
  ref: string | null;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
}
interface Skill {
  uid: string;
  ref: string | null;
  name: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const COPY: Record<
  ProfileFormMode,
  { title: string; lede: string; submit: string; busy: string; done: string }
> = {
  confirm: {
    title: 'Check your profile',
    lede: 'This is what we read from your resume. Correct anything that is wrong, remove what you do not want used, and add what is missing. Nothing is used until you confirm.',
    submit: 'Confirm profile',
    busy: 'Confirming',
    done: 'Profile confirmed.',
  },
  manual: {
    title: 'Fill in your profile',
    lede: 'Add your work history, education and skills. You can change any of it later.',
    submit: 'Save profile',
    busy: 'Saving',
    done: 'Profile saved.',
  },
  edit: {
    title: 'Edit your profile',
    lede: 'Changes you make here are marked as your own words, not as read from your resume.',
    submit: 'Save changes',
    busy: 'Saving',
    done: 'Changes saved.',
  },
};

const str = (value: string | number | null | undefined) => (value == null ? '' : String(value));

function Source({ quote }: { quote: string | null | undefined }) {
  if (quote === undefined) return null;
  return quote ? (
    <p className={styles.source}>
      <b>From your resume:</b> “{quote}”
    </p>
  ) : (
    <p className={styles.sourceMissing}>
      <Icon name="alert" size="sm" />
      We could not find where this came from in your resume. Check it.
    </p>
  );
}

function YearField(props: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  hideLabel?: boolean;
}) {
  return (
    <Field
      label={props.label}
      name={props.name}
      hideLabel={props.hideLabel}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
      inputMode="numeric"
      placeholder="Year"
      autoComplete="off"
      disabled={props.disabled}
    />
  );
}

function MonthField(props: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <SelectField
      label={props.label}
      name={props.name}
      hideLabel
      value={props.value}
      onChange={(event) => props.onChange(event.target.value)}
      disabled={props.disabled}
    >
      <option value="">Month</option>
      {MONTHS.map((month, index) => (
        <option key={month} value={index + 1}>
          {month}
        </option>
      ))}
    </SelectField>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.iconBtn} aria-label={label} onClick={onClick}>
      <Icon name="trash" size="sm" />
    </button>
  );
}

function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={styles.sectionHead}>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

const toYear = (value: string): number | null | 'bad' => {
  if (value === '') return null;
  return /^\d{4}$/.test(value) ? Number(value) : 'bad';
};

export function ProfileForm({ mode, initial, sources, resumeFileId }: ProfileFormProps) {
  const copy = COPY[mode];
  const router = useRouter();
  const toast = useToast();
  const formId = useId();
  const counter = useRef(0);
  const uid = () => `${formId}-${(counter.current += 1)}`;
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(initial.fullName);
  const [headline, setHeadline] = useState(str(initial.headline));
  const [location, setLocation] = useState(str(initial.location));
  const [summary, setSummary] = useState(str(initial.summary));
  const [experience, setExperience] = useState<Experience[]>(() =>
    (initial.experience ?? []).map((entry, index) => ({
      uid: `${formId}-e${index}`,
      ref: entry.ref ?? null,
      company: entry.company,
      title: entry.title,
      location: str(entry.location),
      startMonth: str(entry.startMonth),
      startYear: str(entry.startYear),
      endMonth: str(entry.endMonth),
      endYear: str(entry.endYear),
      isCurrent: entry.isCurrent ?? false,
      highlights: (entry.highlights ?? []).map((highlight, at) => ({
        uid: `${formId}-e${index}h${at}`,
        ref: highlight.ref ?? null,
        text: highlight.text,
      })),
    })),
  );
  const [education, setEducation] = useState<Education[]>(() =>
    (initial.education ?? []).map((entry, index) => ({
      uid: `${formId}-d${index}`,
      ref: entry.ref ?? null,
      institution: entry.institution,
      degree: str(entry.degree),
      fieldOfStudy: str(entry.fieldOfStudy),
      startYear: str(entry.startYear),
      endYear: str(entry.endYear),
    })),
  );
  const [skills, setSkills] = useState<Skill[]>(() =>
    (initial.skills ?? []).map((skill, index) => ({
      uid: `${formId}-s${index}`,
      ref: skill.ref ?? null,
      name: skill.name,
    })),
  );
  const [newSkill, setNewSkill] = useState('');

  const patchExperience = (target: string, patch: Partial<Experience>) =>
    setExperience((list) =>
      list.map((entry) => (entry.uid === target ? { ...entry, ...patch } : entry)),
    );
  const patchHighlights = (target: string, change: (list: Highlight[]) => Highlight[]) =>
    setExperience((list) =>
      list.map((entry) =>
        entry.uid === target ? { ...entry, highlights: change(entry.highlights) } : entry,
      ),
    );
  const patchEducation = (target: string, patch: Partial<Education>) =>
    setEducation((list) =>
      list.map((entry) => (entry.uid === target ? { ...entry, ...patch } : entry)),
    );

  function addSkill() {
    const name = newSkill.trim();
    if (!name) return;
    if (skills.some((skill) => skill.name.toLowerCase() === name.toLowerCase())) {
      setNewSkill('');
      return;
    }
    setSkills((list) => [...list, { uid: uid(), ref: null, name }]);
    setNewSkill('');
  }

  // Skills usually share one resume line, so each distinct line is shown once.
  const skillQuotes = [
    ...skills
      .reduce((map, skill) => {
        const quote = skill.ref ? sources[skill.ref] : undefined;
        if (quote) map.set(quote, [...(map.get(quote) ?? []), skill.name]);
        return map;
      }, new Map<string, string[]>())
      .entries(),
  ];

  function build(): ProfileInput | string {
    const years: (number | null | 'bad')[] = [];
    const year = (value: string) => {
      const parsed = toYear(value);
      years.push(parsed);
      return parsed === 'bad' ? null : parsed;
    };
    const month = (value: string, hasYear: boolean) => (value && hasYear ? Number(value) : null);
    const input: ProfileInput = {
      fullName,
      headline,
      location,
      summary,
      experience: experience.map((entry) => ({
        ref: entry.ref,
        company: entry.company,
        title: entry.title,
        location: entry.location,
        startYear: year(entry.startYear),
        startMonth: month(entry.startMonth, entry.startYear !== ''),
        endYear: entry.isCurrent ? null : year(entry.endYear),
        endMonth: entry.isCurrent ? null : month(entry.endMonth, entry.endYear !== ''),
        isCurrent: entry.isCurrent,
        highlights: entry.highlights
          .filter((highlight) => highlight.text.trim() !== '')
          .map((highlight) => ({ ref: highlight.ref, text: highlight.text })),
      })),
      education: education.map((entry) => ({
        ref: entry.ref,
        institution: entry.institution,
        degree: entry.degree,
        fieldOfStudy: entry.fieldOfStudy,
        startYear: year(entry.startYear),
        endYear: year(entry.endYear),
      })),
      skills: skills.map((skill) => ({ ref: skill.ref, name: skill.name })),
    };
    return years.includes('bad') ? 'Enter each year as four digits, like 2021.' : input;
  }

  function submit() {
    const input = build();
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await saveProfileAction(input, mode === 'confirm' ? resumeFileId : null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast(copy.done);
      router.push(result.next);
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
          title={copy.title}
          actions={mode === 'confirm' ? <Badge tone="green">Resume read</Badge> : undefined}
        />
        <div className={styles.section}>
          <p className={styles.lede}>{copy.lede}</p>
          <div className={styles.grid2}>
            <div>
              <Field
                label="Full name"
                name="fullName"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                maxLength={120}
                required
              />
              <Source quote={sources.fullName} />
            </div>
            <div>
              <Field
                label="Location"
                name="location"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                maxLength={120}
                placeholder="City"
              />
              <Source quote={sources.location} />
            </div>
            <div className={styles.span2}>
              <Field
                label="Headline"
                name="headline"
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
                maxLength={200}
                placeholder="Your current role, in a few words"
              />
              <Source quote={sources.headline} />
            </div>
            <div className={styles.span2}>
              <TextAreaField
                label="Summary"
                name="summary"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                maxLength={2000}
                rows={3}
              />
              <Source quote={sources.summary} />
            </div>
          </div>
        </div>

        <div className={styles.section}>
          <SectionHead title="Experience" />
          {experience.length === 0 ? (
            <p className={styles.small}>No jobs yet. Add the ones you want pitches to draw on.</p>
          ) : null}
          {experience.map((entry, index) => (
            <fieldset key={entry.uid} className={styles.entry} aria-label={`Job ${index + 1}`}>
              <div className={styles.entryHead}>
                <span>Job {index + 1}</span>
                <RemoveButton
                  label={`Remove job ${index + 1}`}
                  onClick={() => setExperience((list) => list.filter((it) => it.uid !== entry.uid))}
                />
              </div>
              <div className={styles.grid2}>
                <Field
                  label="Company"
                  name={`company-${entry.uid}`}
                  value={entry.company}
                  onChange={(event) => patchExperience(entry.uid, { company: event.target.value })}
                  maxLength={200}
                />
                <Field
                  label="Job title"
                  name={`title-${entry.uid}`}
                  value={entry.title}
                  onChange={(event) => patchExperience(entry.uid, { title: event.target.value })}
                  maxLength={200}
                />
                <div className={styles.span2}>
                  <Field
                    label="Location"
                    name={`location-${entry.uid}`}
                    value={entry.location}
                    onChange={(event) =>
                      patchExperience(entry.uid, { location: event.target.value })
                    }
                    maxLength={120}
                  />
                </div>
              </div>
              <div className={styles.dates}>
                <div>
                  <span className={styles.groupLabel}>Started</span>
                  <div className={styles.datePair}>
                    <MonthField
                      label={`Job ${index + 1} start month`}
                      name={`startMonth-${entry.uid}`}
                      value={entry.startMonth}
                      onChange={(value) => patchExperience(entry.uid, { startMonth: value })}
                    />
                    <YearField
                      label={`Job ${index + 1} start year`}
                      name={`startYear-${entry.uid}`}
                      hideLabel
                      value={entry.startYear}
                      onChange={(value) => patchExperience(entry.uid, { startYear: value })}
                    />
                  </div>
                </div>
                <div>
                  <span className={styles.groupLabel}>Ended</span>
                  <div className={styles.datePair}>
                    <MonthField
                      label={`Job ${index + 1} end month`}
                      name={`endMonth-${entry.uid}`}
                      value={entry.isCurrent ? '' : entry.endMonth}
                      onChange={(value) => patchExperience(entry.uid, { endMonth: value })}
                      disabled={entry.isCurrent}
                    />
                    <YearField
                      label={`Job ${index + 1} end year`}
                      name={`endYear-${entry.uid}`}
                      hideLabel
                      value={entry.isCurrent ? '' : entry.endYear}
                      onChange={(value) => patchExperience(entry.uid, { endYear: value })}
                      disabled={entry.isCurrent}
                    />
                  </div>
                </div>
              </div>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={entry.isCurrent}
                  onChange={(event) =>
                    patchExperience(entry.uid, { isCurrent: event.target.checked })
                  }
                />
                I work here now
              </label>
              {entry.ref ? <Source quote={sources[entry.ref]} /> : null}

              <div className={styles.highlights}>
                <span className={styles.groupLabel}>What you did there</span>
                {entry.highlights.map((highlight, at) => (
                  <div key={highlight.uid}>
                    <div className={styles.hlRow}>
                      <TextAreaField
                        label={`Job ${index + 1}, highlight ${at + 1}`}
                        hideLabel
                        name={`highlight-${highlight.uid}`}
                        value={highlight.text}
                        onChange={(event) =>
                          patchHighlights(entry.uid, (list) =>
                            list.map((it) =>
                              it.uid === highlight.uid ? { ...it, text: event.target.value } : it,
                            ),
                          )
                        }
                        maxLength={600}
                        rows={1}
                      />
                      <RemoveButton
                        label={`Remove highlight ${at + 1} of job ${index + 1}`}
                        onClick={() =>
                          patchHighlights(entry.uid, (list) =>
                            list.filter((it) => it.uid !== highlight.uid),
                          )
                        }
                      />
                    </div>
                    {highlight.ref ? <Source quote={sources[highlight.ref]} /> : null}
                  </div>
                ))}
                {entry.highlights.length < LIMITS.highlightsPerEntry ? (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        patchHighlights(entry.uid, (list) => [
                          ...list,
                          { uid: uid(), ref: null, text: '' },
                        ])
                      }
                    >
                      <Icon name="plus" size="sm" />
                      Add a highlight
                    </Button>
                  </div>
                ) : null}
              </div>
            </fieldset>
          ))}
          {experience.length < LIMITS.experience ? (
            <div>
              <Button
                variant="quiet"
                size="sm"
                onClick={() =>
                  setExperience((list) => [
                    ...list,
                    {
                      uid: uid(),
                      ref: null,
                      company: '',
                      title: '',
                      location: '',
                      startMonth: '',
                      startYear: '',
                      endMonth: '',
                      endYear: '',
                      isCurrent: false,
                      highlights: [],
                    },
                  ])
                }
              >
                <Icon name="plus" size="sm" />
                Add a job
              </Button>
            </div>
          ) : null}
        </div>

        <div className={styles.section}>
          <SectionHead title="Education" />
          {education.length === 0 ? <p className={styles.small}>No education added.</p> : null}
          {education.map((entry, index) => (
            <fieldset
              key={entry.uid}
              className={styles.entry}
              aria-label={`Education ${index + 1}`}
            >
              <div className={styles.entryHead}>
                <span>Education {index + 1}</span>
                <RemoveButton
                  label={`Remove education ${index + 1}`}
                  onClick={() => setEducation((list) => list.filter((it) => it.uid !== entry.uid))}
                />
              </div>
              <div className={styles.grid2}>
                <div className={styles.span2}>
                  <Field
                    label="School or college"
                    name={`institution-${entry.uid}`}
                    value={entry.institution}
                    onChange={(event) =>
                      patchEducation(entry.uid, { institution: event.target.value })
                    }
                    maxLength={200}
                  />
                </div>
                <Field
                  label="Degree"
                  name={`degree-${entry.uid}`}
                  value={entry.degree}
                  onChange={(event) => patchEducation(entry.uid, { degree: event.target.value })}
                  maxLength={200}
                />
                <Field
                  label="Field of study"
                  name={`field-${entry.uid}`}
                  value={entry.fieldOfStudy}
                  onChange={(event) =>
                    patchEducation(entry.uid, { fieldOfStudy: event.target.value })
                  }
                  maxLength={200}
                />
                <YearField
                  label="Start year"
                  name={`eduStart-${entry.uid}`}
                  value={entry.startYear}
                  onChange={(value) => patchEducation(entry.uid, { startYear: value })}
                />
                <YearField
                  label="End year"
                  name={`eduEnd-${entry.uid}`}
                  value={entry.endYear}
                  onChange={(value) => patchEducation(entry.uid, { endYear: value })}
                />
              </div>
              {entry.ref ? <Source quote={sources[entry.ref]} /> : null}
            </fieldset>
          ))}
          {education.length < LIMITS.education ? (
            <div>
              <Button
                variant="quiet"
                size="sm"
                onClick={() =>
                  setEducation((list) => [
                    ...list,
                    {
                      uid: uid(),
                      ref: null,
                      institution: '',
                      degree: '',
                      fieldOfStudy: '',
                      startYear: '',
                      endYear: '',
                    },
                  ])
                }
              >
                <Icon name="plus" size="sm" />
                Add education
              </Button>
            </div>
          ) : null}
        </div>

        <div className={styles.section}>
          <SectionHead title="Skills" />
          {skills.length > 0 ? (
            <ul className={styles.chips} aria-label="Skills" role="list">
              {skills.map((skill) => {
                const quote = skill.ref ? sources[skill.ref] : undefined;
                return (
                  <li
                    key={skill.uid}
                    className={[styles.tag, quote === null && styles.tagFlag]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span>{skill.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove skill ${skill.name}`}
                      onClick={() => setSkills((list) => list.filter((it) => it.uid !== skill.uid))}
                    >
                      <Icon name="x" size="sm" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.small}>No skills added.</p>
          )}
          {skills.some((skill) => skill.ref && sources[skill.ref] === null) ? (
            <p className={styles.sourceMissing}>
              <Icon name="alert" size="sm" />
              The highlighted skills were not found word for word in your resume. Keep them only if
              they are true.
            </p>
          ) : null}
          {skillQuotes.map(([quote, names]) => (
            <p key={quote} className={styles.source}>
              <b>From your resume:</b> “{quote}” <span>({names.join(', ')})</span>
            </p>
          ))}
          {skills.length < LIMITS.skills ? (
            <div className={styles.addRow}>
              <Field
                label="Add a skill"
                name="newSkill"
                value={newSkill}
                onChange={(event) => setNewSkill(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addSkill();
                  }
                }}
                maxLength={80}
                autoComplete="off"
              />
              <Button variant="quiet" onClick={addSkill}>
                Add
              </Button>
            </div>
          ) : null}
        </div>

        <div className={styles.foot}>
          {error ? (
            <p className={styles.formError} role="alert">
              {error}
            </p>
          ) : null}
          <span className={styles.footNote}>
            <Icon name="shield" size="sm" />
            Pitches only use facts from your confirmed profile.
          </span>
          {mode === 'edit' ? (
            <ButtonLink href="/profile" variant="quiet">
              Cancel
            </ButtonLink>
          ) : null}
          <Button type="submit" variant="primary" busy={pending}>
            {pending ? copy.busy : copy.submit}
          </Button>
        </div>
      </Card>
    </form>
  );
}
