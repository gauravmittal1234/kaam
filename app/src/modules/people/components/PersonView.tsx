import type { ReactNode } from 'react';
import { Badge, Icon } from '@/components/ui';
import { ENGAGEMENT_LABEL } from '@/lib/engagement';
import { noticeText } from '@/lib/shared-facts';
import { VouchNote } from '@/modules/growth/components/VouchNote';
import { familyName } from '../card';
import type { Fit, FitLine, PersonCard } from '../types';
import styles from './person.module.css';

const ANSWER = {
  yes: { icon: 'check', heard: 'Yes' },
  no: { icon: 'dash', heard: 'No' },
  unknown: { icon: 'info', heard: 'Not known' },
} as const satisfies Record<FitLine['answer'], { icon: 'check' | 'dash' | 'info'; heard: string }>;

const yearsText = (years: number) => `${years} ${years === 1 ? 'year' : 'years'}`;

/** "8 years of work · Product · Pune": the facts that tell one person from another. */
export const lineOf = (card: PersonCard): string[] => [
  ...(card.years === null ? [] : [`${yearsText(card.years)} of work`]),
  ...(card.city ? [card.city] : card.isOpenToRemote ? ['Remote'] : []),
];

/**
 * A person as a hiring team sees them, whole: there is nothing more behind it. The candidate's own
 * preview is this same part, so the two can never differ.
 */
export function PersonView({
  card,
  fit,
  isSample,
  headingLevel = 2,
  mark,
}: {
  card: PersonCard;
  /** Beside which role. Left out on the candidate's own preview. */
  fit?: Fit;
  isSample?: boolean;
  headingLevel?: 2 | 3;
  mark?: ReactNode;
}) {
  const Title = headingLevel === 2 ? 'h2' : 'h3';
  const Part = headingLevel === 2 ? 'h3' : 'h4';
  const family = familyName(card.family);
  const longest = Math.max(1, ...card.jobs.map((job) => job.years ?? 0));
  const asked = new Set(fit?.skills.map(({ name }) => name.toLowerCase()));
  const other = card.skills.filter((name) => !asked.has(name.toLowerCase()));
  const wants = [
    ...card.engagements.map((kind) => ENGAGEMENT_LABEL[kind]),
    ...(card.isOpenToRemote ? ['Remote'] : []),
    ...card.places.filter((place) => place !== card.city),
  ];
  return (
    <article className={styles.person} data-testid="person-card">
      <header>
        <span className={styles.mark} aria-hidden="true">
          <Icon name="user" />
        </span>
        <div>
          <Title>{card.title}</Title>
          <p>{[...lineOf(card), ...(family ? [`In ${family}`] : [])].join(' · ')}</p>
        </div>
        {isSample ? <Badge tone="indigo">Example</Badge> : mark}
      </header>
      {card.vouches?.map(({ id, ...vouch }) => (
        <VouchNote key={id} {...vouch} />
      ))}
      {fit ? (
        <section>
          <Part>Beside your role</Part>
          <ul className={styles.lines} data-testid="fit-lines">
            {fit.lines
              // The skills stand one by one right under it.
              .filter(({ topic }) => topic !== 'skills')
              .map(({ topic, answer, text }) => (
                <li key={topic} data-answer={answer}>
                  <Icon name={ANSWER[answer].icon} size="sm" />
                  <span>
                    <span className="visually-hidden">{ANSWER[answer].heard}: </span>
                    {text}
                  </span>
                </li>
              ))}
          </ul>
          {fit.skills.length > 0 ? (
            <ul className={styles.skills} aria-label="Skills you ask for">
              {fit.skills.map(({ name, has }) => (
                <li key={name} data-has={has}>
                  <Icon name={has ? 'check' : 'dash'} size="sm" />
                  {name}
                  {has ? null : <span className="visually-hidden">, not on the profile</span>}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {card.jobs.length > 0 ? (
        <section>
          <Part>Work so far</Part>
          <ol className={styles.jobs}>
            {card.jobs.map((job, index) => (
              <li key={index}>
                <span>
                  {job.title}
                  {job.isNow ? <b>Now</b> : null}
                </span>
                {job.years === null ? (
                  <small>No dates given</small>
                ) : (
                  <>
                    <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
                      <rect
                        width={Math.max(6, (job.years / longest) * 100)}
                        height="6"
                        rx="1"
                        data-now={job.isNow || undefined}
                      />
                    </svg>
                    <small>{job.years === 0 ? 'Under a year' : yearsText(job.years)}</small>
                  </>
                )}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {other.length > 0 ? (
        <section>
          <Part>{fit ? 'Other skills' : 'Skills'}</Part>
          <ul className={styles.skills}>
            {other.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {wants.length > 0 || card.noticeDays !== null ? (
        <section>
          <Part>Open to</Part>
          <p className={styles.wants}>{wants.join(' · ') || 'Not said'}</p>
          {card.noticeDays === null ? null : (
            <p className={styles.wants}>{noticeText(card.noticeDays)}</p>
          )}
        </section>
      ) : null}
    </article>
  );
}
