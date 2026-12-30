'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { addSkillAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';
import { Button, Icon, useReorder, useToast } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { SkillGain } from '../build';
import styles from './market.module.css';

const OTHERS = 5;
const jobs = (count: number) => `${count.toLocaleString('en-IN')} ${count === 1 ? 'job' : 'jobs'}`;

/**
 * The skills they do not list, the one that would open most first. Under each, jobs that ask for
 * it with the fit before and after, and one press to say they have it already.
 */
export function SkillGains({
  gains,
  likeCount,
  isExample,
}: {
  gains: SkillGain[];
  likeCount: number;
  /** Not their own skills: nothing can be added. */
  isExample: boolean;
}) {
  const toast = useToast();
  const list = useReorder<HTMLDivElement>(gains.map((gain) => gain.skill).join());
  const [open, setOpen] = useState<string | null>(gains[0]?.skill ?? null);
  const [adding, setAdding] = useState<string | null>(null);
  const [isPending, start] = useTransition();
  const have = (skill: string) => {
    setAdding(skill);
    start(async () => {
      const result = await reach(() => addSkillAction(skill));
      toast(
        result.ok ? `${skill} is in your profile. Your jobs were counted again.` : result.error,
      );
      setAdding(null);
    });
  };
  const most = Math.max(1, ...gains.map((gain) => gain.asked));
  const row = (gain: SkillGain) => {
    const isOpen = open === gain.skill;
    return (
      <li key={gain.skill} data-move-key={gain.skill}>
        <button
          type="button"
          className={styles.gain}
          aria-expanded={isOpen}
          onClick={() => setOpen(isOpen ? null : gain.skill)}
        >
          {gain.opens > 0 ? (
            <b>
              +{gain.opens}
              <span className="visually-hidden"> more jobs would be a strong fit with </span>
            </b>
          ) : null}
          <span className={styles.named}>
            <strong>{gain.skill}</strong>
            <small>
              {gain.raises === 0
                ? 'Would not change your fit'
                : `Lifts your fit on ${jobs(gain.raises)}`}
            </small>
          </span>
          <span className={styles.asked}>
            <svg width="100%" height="6" aria-hidden="true">
              <rect width="100%" height="6" rx="3" data-track="" />
              <rect width={`${(100 * gain.asked) / most}%`} height="6" rx="3" />
            </svg>
            <small>
              asked for in {gain.asked} of {likeCount}
            </small>
          </span>
          <Icon name="down" size="sm" />
        </button>
        {isOpen ? (
          <div className={styles.gainMore}>
            <ul>
              {gain.jobs.map((job) => (
                <li key={job.id}>
                  <Link href={`/matches/${job.id}`}>{job.title}</Link>
                  <small>{shownName(job.company)}</small>
                  <span>
                    {job.after > job.before ? (
                      <>
                        {job.before} <Icon name="next" size="sm" />
                        <span className="visually-hidden">becomes</span> <b>{job.after}</b>
                      </>
                    ) : (
                      `Stays ${job.before}`
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {isExample ? null : (
              <p>
                <Button
                  size="sm"
                  busy={isPending && adding === gain.skill}
                  onClick={() => have(gain.skill)}
                >
                  <Icon name="check" size="sm" />I have this
                </Button>
                <small>
                  Adds {gain.skill} to your profile. Only what you can show in an interview.
                </small>
              </p>
            )}
          </div>
        ) : null}
      </li>
    );
  };
  const opening = gains.filter((gain) => gain.opens > 0);
  const others = gains.filter((gain) => gain.opens === 0).slice(0, OTHERS);
  return (
    <div ref={list}>
      {opening.length > 0 ? <ol className={styles.gains}>{opening.map(row)}</ol> : null}
      {others.length > 0 ? (
        <>
          <h3 className={styles.alsoHead}>
            {opening.length > 0
              ? 'Asked for too, but no job turns on them alone'
              : 'No single skill makes one more job a strong fit. These are asked for most.'}
          </h3>
          <ul className={styles.gains} data-also="">
            {others.map(row)}
          </ul>
        </>
      ) : null}
    </div>
  );
}
