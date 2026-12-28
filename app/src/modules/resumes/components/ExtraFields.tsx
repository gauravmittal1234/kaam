'use client';

import { Button, Field, Icon, TextAreaField } from '@/components/ui';
import { educationKey } from '../build';
import {
  safeLink,
  MAX_EXTRA_LINES,
  MAX_PROJECT_LINES,
  MAX_PROJECTS,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import styles from './resume.module.css';

/**
 * What the profile has no place for: projects, achievements, certificates, languages and marks.
 * Typed here, shown on the page at once, and used on this resume only.
 */

type Extras = ResumeSettings['extras'];
type Project = Extras['projects'][number];
interface Props {
  extras: Extras;
  onChange: (update: (extras: Extras) => Extras) => void;
}

const EMPTY: Project = { title: '', link: '', dates: '', points: [] };
/** A line is a line of the box. An empty last one is someone about to type. */
const linesOf = (text: string, max: number) =>
  text
    .split('\n')
    .slice(0, max)
    .map((line) => line.slice(0, 300));

export function ProjectFields({ extras, onChange }: Props) {
  const { projects } = extras;
  const set = (index: number, change: Partial<Project>) =>
    onChange((now) => ({
      ...now,
      projects: now.projects.map((each, at) => (at === index ? { ...each, ...change } : each)),
    }));
  return (
    <div className={styles.fields}>
      {projects.length === 0 ? (
        <p className={styles.small}>
          Work, course or own projects. For a first job or a tech role, two or three say more than a
          list of skills.
        </p>
      ) : null}
      {projects.map((project, index) => (
        <fieldset key={index} className={styles.project}>
          <legend>{project.title.trim() || `Project ${index + 1}`}</legend>
          <Field
            name={`project-${index}-name`}
            label="Name"
            value={project.title}
            maxLength={160}
            onChange={(event) => set(index, { title: event.target.value })}
          />
          <Field
            name={`project-${index}-link`}
            label="Link"
            hint="Optional"
            value={project.link}
            maxLength={200}
            inputMode="url"
            autoCapitalize="none"
            error={
              project.link.trim() && !safeLink(project.link)
                ? 'Check the link. It is left out until it is right.'
                : undefined
            }
            onChange={(event) => set(index, { link: event.target.value })}
          />
          <Field
            name={`project-${index}-dates`}
            label="When"
            hint="Optional. For example: Jan to Mar 2026"
            value={project.dates}
            maxLength={60}
            onChange={(event) => set(index, { dates: event.target.value })}
          />
          <TextAreaField
            name={`project-${index}-lines`}
            label="What you did"
            hint={`One line each, up to ${MAX_PROJECT_LINES}. What you built, with what, and what came of it.`}
            rows={4}
            value={project.points.join('\n')}
            onChange={(event) =>
              set(index, { points: linesOf(event.target.value, MAX_PROJECT_LINES) })
            }
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${project.title.trim() || `project ${index + 1}`}`}
            onClick={() =>
              onChange((now) => ({
                ...now,
                projects: now.projects.filter((_, at) => at !== index),
              }))
            }
          >
            <Icon name="trash" size="sm" />
            Remove
          </Button>
        </fieldset>
      ))}
      {projects.length < MAX_PROJECTS ? (
        <Button
          onClick={() => onChange((now) => ({ ...now, projects: [...now.projects, { ...EMPTY }] }))}
        >
          <Icon name="plus" size="sm" />
          {projects.length === 0 ? 'Add a project' : 'Add another'}
        </Button>
      ) : null}
    </div>
  );
}

const MORE = [
  {
    key: 'achievements',
    label: 'Achievements',
    hint: 'One per line. Say out of how many: 2nd of 140 teams, Smart India Hackathon 2025.',
  },
  { key: 'certificates', label: 'Certificates', hint: 'One per line, with who gave it and when.' },
  { key: 'languages', label: 'Languages', hint: 'One per line. For example: Hindi, fluent' },
] as const;

export function MoreFields({ extras, onChange }: Props) {
  return (
    <div className={styles.fields}>
      <p className={styles.small}>Leave a box empty and it stays off your resume.</p>
      {MORE.map(({ key, label, hint }) => (
        <TextAreaField
          key={key}
          name={key}
          label={label}
          hint={hint}
          rows={3}
          value={extras[key].join('\n')}
          onChange={(event) => {
            const lines =
              event.target.value === '' ? [] : linesOf(event.target.value, MAX_EXTRA_LINES);
            onChange((now) => ({ ...now, [key]: lines }));
          }}
        />
      ))}
    </div>
  );
}

export function MarksFields({ extras, onChange, source }: Props & { source: ResumeSource }) {
  return (
    <div className={styles.fields}>
      <p className={styles.small}>Marks are optional. Write them exactly as on the marksheet.</p>
      {source.education.map((entry, index) => {
        const key = educationKey(entry);
        return (
          <Field
            key={`${key}-${index}`}
            name={`marks-${index}`}
            label={`Marks, ${entry.degree ?? entry.institution}`}
            placeholder="8.4 CGPA"
            maxLength={40}
            value={extras.marks.find((item) => item.key === key)?.text ?? ''}
            onChange={(event) => {
              const text = event.target.value;
              onChange((now) => ({
                ...now,
                marks: [
                  ...now.marks.filter((item) => item.key !== key),
                  ...(text === '' ? [] : [{ key, text }]),
                ],
              }));
            }}
          />
        );
      })}
    </div>
  );
}
