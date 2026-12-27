'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { saveProfileAction } from '@/app/actions/profile';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  Field,
  Frame,
  Icon,
  PageHeader,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { LIMITS, type ProfileInput } from '../types';
import { CheckList } from './CheckList';
import { EntryShell, MonthField, Quotes, RemoveButton, Source, YearField } from './FormParts';
import { FIELD, listChecks, period, when, type Check } from './review';
import { SetupStep } from './SetupStep';
import styles from './form.module.css';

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
  /** Part of setting up for the first time: preferences come next. */
  isSetup?: boolean;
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

const COPY: Record<
  ProfileFormMode,
  { title: string; lede: string; submit: string; busy: string; done: string }
> = {
  confirm: {
    title: 'Check your profile',
    lede: 'This is what we read from your resume. Correct what is wrong and remove what you do not want used. Nothing is used until you confirm.',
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
    lede: 'What you change here is marked as your own words, not as read from your resume.',
    submit: 'Save changes',
    busy: 'Saving',
    done: 'Changes saved.',
  },
};

const str = (value: string | number | null | undefined) => (value == null ? '' : String(value));

const toYear = (value: string): number | null | 'bad' => {
  if (value === '') return null;
  return /^\d{4}$/.test(value) ? Number(value) : 'bad';
};

function bringIntoView(id: string) {
  const field = document.getElementById(id);
  field?.scrollIntoView({ block: 'center' });
  field?.focus({ preventScroll: true });
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function ProfileForm({
  mode,
  initial,
  sources,
  resumeFileId,
  isSetup = false,
}: ProfileFormProps) {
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
  /** Lines the person has said are right. Kept here only: it shortens the list to check. */
  const [agreed, setAgreed] = useState<ReadonlySet<string>>(new Set());
  const agree = (...refs: (string | null)[]) =>
    setAgreed((list) => new Set([...list, ...refs.filter((ref) => ref !== null)]));

  const checks =
    mode === 'confirm'
      ? listChecks(
          { fullName, headline, location, summary, experience, education, skills },
          sources,
          agreed,
        )
      : [];
  /** Jobs and schools that show their fields. The rest show what they say. */
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(checks.filter((check) => check.kind === 'missing').map((it) => it.entry ?? '')),
  );
  const setIsOpen = (target: string, isOpen: boolean) =>
    setOpen((list) => {
      const next = new Set(list);
      if (isOpen) next.add(target);
      else next.delete(target);
      return next;
    });

  /** Open the job it is in, if any, and put the cursor on the control that settles it. */
  function goTo(check: Check) {
    const { entry } = check;
    if (entry) flushSync(() => setIsOpen(entry, true));
    document.getElementById(check.target)?.focus();
  }
  const isUnsure = (ref: string | null) =>
    ref !== null && sources[ref] === null && !agreed.has(ref);
  /** A field of "About you": only what we are unsure of. The lines it rests on close the card. */
  const doubt = (ref: string) => (isUnsure(ref) ? source(ref) : null);
  const aboutQuotes = ['fullName', 'location', 'headline', 'summary'].flatMap(
    (ref) => sources[ref] ?? [],
  );
  const source = (ref: string | null) =>
    ref === null ? null : (
      <Source quote={sources[ref]} isAgreed={agreed.has(ref)} onAgree={() => agree(ref)} />
    );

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
    // What a job or a school must have. Shown where it is missing, so it can be seen.
    const blank = [
      ...experience.filter((entry) => !entry.company.trim() || !entry.title.trim()),
      ...education.filter((entry) => !entry.institution.trim()),
    ];
    const badYears = [...experience, ...education].filter((entry) =>
      [entry.startYear, entry.endYear].some((year) => toYear(year) === 'bad'),
    );
    if (blank.length > 0 || badYears.length > 0) {
      setOpen((list) => new Set([...list, ...[...blank, ...badYears].map((entry) => entry.uid)]));
    }
    // The first of them comes into view: it may be far from the button that was pressed.
    const [toFix] = [...badYears, ...blank];
    const at = !fullName.trim() ? FIELD.name : toFix ? FIELD.of(toFix.uid, 'first') : null;
    const show = () => {
      if (at) requestAnimationFrame(() => bringIntoView(at));
    };
    if (typeof input === 'string') {
      setError(input);
      show();
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await saveProfileAction(input, mode === 'confirm' ? resumeFileId : null);
      if (!result.ok) {
        setError(result.error);
        show();
        return;
      }
      toast(copy.done);
      router.push(result.next);
      router.refresh();
    });
  }

  const { length: toCheck } = checks;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      // What the last save said is out of date as soon as something changes.
      onChange={() => setError(null)}
    >
      <Frame kind="single">
        <div className={styles.top}>
          {isSetup ? <SetupStep step={1} /> : null}
          <PageHeader
            title={copy.title}
            subtitle={copy.lede}
            back={mode === 'edit' ? { href: '/profile', label: 'Profile' } : undefined}
          />
        </div>

        {mode === 'confirm' ? <CheckList checks={checks} onGo={goTo} /> : null}

        <Card>
          <CardHeader title="About you" />
          <div className={styles.fields}>
            <div>
              <Field
                id={FIELD.name}
                label="Full name"
                name="fullName"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                maxLength={120}
                required
              />
              {doubt('fullName')}
            </div>
            <div>
              <Field
                id={FIELD.location}
                label="Location"
                name="location"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                maxLength={120}
                placeholder="City"
              />
              {doubt('location')}
            </div>
            <div className={styles.wide}>
              <Field
                id={FIELD.headline}
                label="Headline"
                name="headline"
                value={headline}
                onChange={(event) => setHeadline(event.target.value)}
                maxLength={200}
                placeholder="Your current role, in a few words"
              />
              {doubt('headline')}
            </div>
            <div className={styles.wide}>
              <TextAreaField
                id={FIELD.summary}
                label="Summary"
                name="summary"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                maxLength={2000}
                rows={3}
              />
              {doubt('summary')}
            </div>
            <div className={styles.wide}>
              <Quotes quotes={aboutQuotes} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Experience"
            subtitle={
              experience.length === 0 ? 'Add the jobs you want pitches to draw on.' : undefined
            }
          />
          {experience.map((entry, index) => {
            const said = {
              start: when(Number(entry.startYear) || null, Number(entry.startMonth) || null),
              end: when(Number(entry.endYear) || null, Number(entry.endMonth) || null),
            };
            const unsure = [entry, ...entry.highlights].filter((line) => isUnsure(line.ref));
            return (
              <EntryShell
                key={entry.uid}
                what={`job ${index + 1}`}
                title={entry.title || 'No job title yet'}
                subtitle={entry.company || 'No company yet'}
                meta={[period(said.start, said.end, entry.isCurrent), entry.location]
                  .filter(Boolean)
                  .join(' · ')}
                badge={
                  unsure.length > 0 ? (
                    <Badge tone="amber">{plural(unsure.length, 'line')} to check</Badge>
                  ) : undefined
                }
                quotes={[entry, ...entry.highlights].flatMap(({ ref }) =>
                  ref && sources[ref] ? [sources[ref]] : [],
                )}
                isOpen={open.has(entry.uid)}
                onToggle={(isOpen) => setIsOpen(entry.uid, isOpen)}
                onRemove={() => setExperience((list) => list.filter((it) => it.uid !== entry.uid))}
                read={
                  <>
                    {isUnsure(entry.ref) ? source(entry.ref) : null}
                    {entry.highlights.length > 0 ? (
                      <ul className={styles.lines}>
                        {entry.highlights.map((highlight) => (
                          <li key={highlight.uid}>
                            {highlight.text}
                            {isUnsure(highlight.ref) ? source(highlight.ref) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                }
              >
                <div className={styles.grid2}>
                  <Field
                    id={FIELD.of(entry.uid, 'first')}
                    label="Company"
                    name={`company-${entry.uid}`}
                    value={entry.company}
                    onChange={(event) =>
                      patchExperience(entry.uid, { company: event.target.value })
                    }
                    maxLength={200}
                  />
                  <Field
                    label="Job title"
                    name={`title-${entry.uid}`}
                    value={entry.title}
                    onChange={(event) => patchExperience(entry.uid, { title: event.target.value })}
                    maxLength={200}
                  />
                  <div className={styles.wide}>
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
                        id={FIELD.of(entry.uid, 'start')}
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
                        id={FIELD.of(entry.uid, 'end')}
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
                {source(entry.ref)}

                <div className={styles.highlights}>
                  <span className={styles.groupLabel}>What you did there</span>
                  {entry.highlights.map((highlight, at) => (
                    <div key={highlight.uid}>
                      <div className={styles.lineRow}>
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
                      {source(highlight.ref)}
                    </div>
                  ))}
                  {entry.highlights.length < LIMITS.highlightsPerEntry ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className={styles.start}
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
                  ) : null}
                </div>
              </EntryShell>
            );
          })}
          {experience.length < LIMITS.experience ? (
            <div className={styles.add}>
              <Button
                id={FIELD.addJob}
                size="sm"
                onClick={() => {
                  const added = uid();
                  flushSync(() => {
                    setExperience((list) => [
                      ...list,
                      {
                        uid: added,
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
                    ]);
                    setIsOpen(added, true);
                  });
                  document.getElementById(FIELD.of(added, 'first'))?.focus();
                }}
              >
                <Icon name="plus" size="sm" />
                Add a job
              </Button>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader title="Education" />
          {education.map((entry, index) => (
            <EntryShell
              key={entry.uid}
              what={`education ${index + 1}`}
              title={entry.institution || 'No school or college yet'}
              subtitle={[entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ')}
              meta={period(entry.startYear || null, entry.endYear || null, false) ?? ''}
              badge={isUnsure(entry.ref) ? <Badge tone="amber">To check</Badge> : undefined}
              quotes={entry.ref && sources[entry.ref] ? [sources[entry.ref] as string] : []}
              isOpen={open.has(entry.uid)}
              onToggle={(isOpen) => setIsOpen(entry.uid, isOpen)}
              onRemove={() => setEducation((list) => list.filter((it) => it.uid !== entry.uid))}
              read={isUnsure(entry.ref) ? source(entry.ref) : null}
            >
              <div className={styles.grid2}>
                <div className={styles.wide}>
                  <Field
                    id={FIELD.of(entry.uid, 'first')}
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
              {source(entry.ref)}
            </EntryShell>
          ))}
          {education.length < LIMITS.education ? (
            <div className={styles.add}>
              <Button
                id={FIELD.addEducation}
                size="sm"
                onClick={() => {
                  const added = uid();
                  flushSync(() => {
                    setEducation((list) => [
                      ...list,
                      {
                        uid: added,
                        ref: null,
                        institution: '',
                        degree: '',
                        fieldOfStudy: '',
                        startYear: '',
                        endYear: '',
                      },
                    ]);
                    setIsOpen(added, true);
                  });
                  document.getElementById(FIELD.of(added, 'first'))?.focus();
                }}
              >
                <Icon name="plus" size="sm" />
                Add education
              </Button>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader title="Skills" />
          <div className={styles.skills}>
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
                      onClick={() => setSkills((list) => list.filter((it) => it.uid !== skill.uid))}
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
                  The marked skills are not in your resume word for word. Keep them only if they are
                  true.
                </span>
                <button type="button" onClick={() => agree(...skills.map((skill) => skill.ref))}>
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
                <Button onClick={addSkill}>Add</Button>
              </div>
            ) : null}
            {skillQuotes.length > 0 ? (
              <details className={styles.quotes}>
                <summary>From your resume</summary>
                <ul>
                  {skillQuotes.map(([quote, names]) => (
                    <li key={quote}>
                      “{quote}” <span>({names.join(', ')})</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        </Card>

        <p className={styles.promise}>
          <Icon name="shield" size="sm" />
          Pitches only use facts from your confirmed profile.
        </p>

        <div className={styles.saveBar}>
          <div className={styles.saveNote}>
            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : toCheck > 0 ? (
              <p>{plural(toCheck, 'thing')} left to check</p>
            ) : mode === 'confirm' ? (
              <p>Read it through, then confirm. You can change it later.</p>
            ) : null}
          </div>
          {mode === 'edit' ? <ButtonLink href="/profile">Cancel</ButtonLink> : null}
          <Button type="submit" variant="primary" busy={pending}>
            {pending ? copy.busy : copy.submit}
          </Button>
        </div>
      </Frame>
    </form>
  );
}
