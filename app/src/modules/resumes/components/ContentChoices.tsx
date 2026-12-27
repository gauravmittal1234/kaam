'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/ui';
import { datesOf, jobKeys, orderedSkills } from '../build';
import type { ResumeSettings, ResumeSource } from '../types';
import styles from './resume.module.css';

type Change = (update: (settings: ResumeSettings) => ResumeSettings) => void;

const without = (list: string[], key: string) => list.filter((item) => item !== key);
const toggled = (list: string[], key: string, isShown: boolean) =>
  isShown ? without(list, key) : [...without(list, key), key];

/** Which jobs and lines are on the resume. */
export function JobChoices({
  source,
  settings,
  change,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  change: Change;
}) {
  const keys = jobKeys(source.experience);
  return (
    <ul className={styles.jobs}>
      {source.experience.map((job, index) => {
        const { key, lines } = keys[index]!;
        const isShown = !settings.hiddenJobs.includes(key);
        const shown = lines.filter((line) => !settings.hiddenLines.includes(line)).length;
        return (
          <li key={key}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={isShown}
                onChange={(event) => {
                  const isOn = event.target.checked;
                  change((now) => ({
                    ...now,
                    hiddenJobs: toggled(now.hiddenJobs, key, isOn),
                  }));
                }}
              />
              <span>
                {job.company}
                <small>{[job.title, datesOf(job)].filter(Boolean).join(', ')}</small>
              </span>
            </label>
            {isShown && lines.length > 0 ? (
              <details className={styles.lines}>
                <summary>
                  {shown} of {lines.length} {lines.length === 1 ? 'line' : 'lines'}
                  <span className="visually-hidden"> shown for {job.company}</span>
                </summary>
                <ul>
                  {job.highlights.map((text, at) => {
                    const line = lines[at]!;
                    return (
                      <li key={line}>
                        <label className={styles.check}>
                          <input
                            type="checkbox"
                            checked={!settings.hiddenLines.includes(line)}
                            onChange={(event) => {
                              const isOn = event.target.checked;
                              change((now) => ({
                                ...now,
                                hiddenLines: toggled(now.hiddenLines, line, isOn),
                              }));
                            }}
                          />
                          <span>{text}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Which skill comes first. */
export function SkillChoices({
  source,
  settings,
  change,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  change: Change;
}) {
  if (source.skills.length < 2) return <EditInProfile />;
  return (
    <SkillOrder
      skills={orderedSkills(source.skills, settings.skillOrder)}
      onOrder={(skillOrder) => change((now) => ({ ...now, skillOrder }))}
    />
  );
}

/** The words themselves belong to the profile. */
export function EditInProfile() {
  return (
    <Link href="/profile" className={styles.go}>
      Change the words in your profile
      <Icon name="next" size="sm" />
    </Link>
  );
}

function SkillOrder({
  skills,
  onOrder,
}: {
  skills: string[];
  onOrder: (skills: string[]) => void;
}) {
  const [said, setSaid] = useState('');
  const move = (index: number, by: -1 | 1) => {
    const next = [...skills];
    const [name] = next.splice(index, 1);
    next.splice(index + by, 0, name!);
    onOrder(next);
    setSaid(`${name} is now number ${index + by + 1} of ${skills.length}.`);
  };
  return (
    <div>
      <p className={styles.small}>The first ones are read. Move them up.</p>
      <ol className={styles.skills}>
        {skills.map((name, index) => (
          <li key={name}>
            <span>{name}</span>
            <button
              type="button"
              className={styles.up}
              aria-label={`Move ${name} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              <Icon name="down" size="sm" />
            </button>
            <button
              type="button"
              aria-label={`Move ${name} down`}
              disabled={index === skills.length - 1}
              onClick={() => move(index, 1)}
            >
              <Icon name="down" size="sm" />
            </button>
          </li>
        ))}
      </ol>
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </div>
  );
}
