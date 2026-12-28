'use client';

import { Button, CompanyMark, Dialog, Icon } from '@/components/ui';
import { firstEdit } from '../../review/change';
import { aimAt } from '../../review/skills';
import {
  FAMILIES,
  FAMILY_LABEL,
  type AimJob,
  type Edit,
  type Family,
  type Target,
} from '../../review/types';
import type { ResumeSource } from '../../types';
import styles from './review.module.css';

/** What the resume is for: one job, or a kind of work. */
export function AimDialog({
  isOpen,
  onClose,
  jobs,
  target,
  family,
  onAim,
}: {
  isOpen: boolean;
  onClose: () => void;
  jobs: AimJob[];
  target: Target;
  family: Family | null;
  onAim: (target: Target) => void;
}) {
  return (
    <Dialog title="Aim it at a job" isOpen={isOpen} onClose={onClose}>
      <div className={styles.aim}>
        {jobs.length > 0 ? (
          <ul>
            {jobs.map((job) => {
              const isChosen = target?.kind === 'job' && target.roleId === job.roleId;
              return (
                <li key={job.roleId}>
                  <button
                    type="button"
                    aria-pressed={isChosen}
                    onClick={() => onAim({ kind: 'job', roleId: job.roleId })}
                  >
                    <CompanyMark name={job.company} />
                    <span>
                      <b>{job.title}</b>
                      <small>
                        {job.company}
                        {job.because === 'applied' ? ' · You applied' : ''}
                      </small>
                    </span>
                    {isChosen ? <Icon name="check" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <fieldset className={styles.chips}>
          <legend>{jobs.length > 0 ? 'Or a kind of work' : 'Pick a kind of work'}</legend>
          {FAMILIES.map((one) => (
            <label key={one}>
              <input
                type="radio"
                name="family"
                checked={target?.kind !== 'job' && family === one}
                // A press on the one it already is chooses it for good.
                onClick={() => onAim({ kind: 'family', family: one })}
                onChange={() => undefined}
              />
              <span>{FAMILY_LABEL[one]}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </Dialog>
  );
}

/** One job's asked-for skills held against the resume, and the lines that speak to it. */
export function AimPanel({
  job,
  source,
  isBusy,
  onApply,
}: {
  job: AimJob;
  source: ResumeSource;
  isBusy: boolean;
  onApply: (edits: Edit[], said: string) => void;
}) {
  const view = aimAt(job.asks, source);
  const add = (name: string) =>
    onApply(
      [{ kind: 'skills', from: source.skills, to: [...source.skills, name] }],
      `${name} is in your skills.`,
    );
  const total = job.asks.length;
  const has = view.listed.length + view.inLines.length;
  return (
    <section className={styles.card} aria-labelledby="aim-title" data-testid="review-aim">
      <header className={styles.aimHead}>
        <CompanyMark name={job.company} />
        <div>
          <h2 id="aim-title">{job.title}</h2>
          <p>{job.company}</p>
        </div>
      </header>
      {total === 0 ? (
        <p className={styles.aimNote}>This posting names no skills we can match.</p>
      ) : (
        <>
          <p className={styles.aimNote}>
            It names {total} {total === 1 ? 'skill' : 'skills'}. Your resume shows {has}.
          </p>
          {view.listed.length > 0 ? (
            <div className={styles.aimPart}>
              <h3>In your skills</h3>
              <ul className={styles.has}>
                {view.listed.map((name) => (
                  <li key={name}>
                    <Icon name="check" size="sm" />
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {view.inLines.length > 0 ? (
            <div className={styles.aimPart}>
              <h3>In your lines, not in your skills</h3>
              <AddList names={view.inLines.map((item) => item.name)} isBusy={isBusy} onAdd={add} />
            </div>
          ) : null}
          {view.absent.length > 0 ? (
            <div className={styles.aimPart}>
              <h3>Not on your resume</h3>
              <p>Add only what you have.</p>
              <AddList names={view.absent} isBusy={isBusy} onAdd={add} />
            </div>
          ) : null}
        </>
      )}
      {view.lines.length > 0 ? (
        <div className={styles.aimPart}>
          <h3>Your lines that speak to it</h3>
          <ul className={styles.speaks}>
            {view.lines.map((line) => (
              <li key={`${line.job}-${line.line}`}>
                <p>
                  {line.text}
                  <small>
                    {source.experience[line.job]?.company} · {line.names.join(', ')}
                  </small>
                </p>
                {line.line === 0 ? (
                  <span className={styles.first}>
                    <Icon name="check" size="sm" />
                    First
                  </span>
                ) : (
                  <Button
                    size="sm"
                    busy={isBusy}
                    aria-label={`Put first: ${line.text}`}
                    onClick={() =>
                      onApply(
                        [firstEdit(source, line.job, line.line)],
                        'It is the first line of that job now.',
                      )
                    }
                  >
                    Put first
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function AddList({
  names,
  isBusy,
  onAdd,
}: {
  names: string[];
  isBusy: boolean;
  onAdd: (name: string) => void;
}) {
  return (
    <ul className={styles.adds}>
      {names.map((name) => (
        <li key={name}>
          <button
            type="button"
            aria-disabled={isBusy || undefined}
            aria-label={`Add ${name} to my skills`}
            onClick={() => (isBusy ? undefined : onAdd(name))}
          >
            <Icon name="plus" size="sm" />
            {name}
          </button>
        </li>
      ))}
    </ul>
  );
}
