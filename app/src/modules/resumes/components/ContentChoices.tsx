'use client';

import { useState } from 'react';
import { Card, CardHeader, Icon } from '@/components/ui';
import { datesOf, jobKeys, orderedSkills } from '../build';
import { RESUME_SECTIONS, SECTION_LABEL, type ResumeSettings, type ResumeSource } from '../types';
import styles from './resume.module.css';

type Change = (update: (settings: ResumeSettings) => ResumeSettings) => void;

const without = (list: string[], key: string) => list.filter((item) => item !== key);
const toggled = (list: string[], key: string, isShown: boolean) =>
  isShown ? without(list, key) : [...without(list, key), key];

/** Which parts, jobs and lines are on the resume, and which skill comes first. */
export function ContentChoices({
  source,
  settings,
  change,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  change: Change;
}) {
  const keys = jobKeys(source.experience);
  const has: Record<(typeof RESUME_SECTIONS)[number], boolean> = {
    summary: Boolean(source.summary?.trim()),
    experience: source.experience.length > 0,
    education: source.education.length > 0,
    skills: source.skills.length > 0,
  };
  return (
    <Card id="content" className={styles.anchor}>
      <CardHeader
        title="What it shows"
        subtitle="Hiding a line here leaves your profile as it is."
      />
      <ul className={styles.content}>
        {RESUME_SECTIONS.filter((section) => has[section]).map((section) => (
          <li key={section}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={settings.sections[section]}
                onChange={(event) => {
                  const isShown = event.target.checked;
                  change((now) => ({
                    ...now,
                    sections: { ...now.sections, [section]: isShown },
                  }));
                }}
              />
              <b>{SECTION_LABEL[section]}</b>
            </label>
            {section === 'experience' && settings.sections.experience ? (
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
            ) : null}
            {section === 'skills' && settings.sections.skills && source.skills.length > 1 ? (
              <SkillOrder
                skills={orderedSkills(source.skills, settings.skillOrder)}
                onOrder={(skillOrder) => change((now) => ({ ...now, skillOrder }))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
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
    <details className={styles.lines}>
      <summary>Change the order</summary>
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
    </details>
  );
}
