import type { ReactNode } from 'react';
import { CompanyMark, Icon, Money } from '@/components/ui';
import type { MoneyRange } from '@/lib/rupees';
import styles from './job-card.module.css';

/**
 * card: stands on its own, in a list of jobs to choose from.
 * row: one of a few inside a card that has its own title, with the facts in columns.
 * inset: a job mentioned inside something else, such as a post.
 */
export type JobCardLook = 'card' | 'row' | 'inset';

export interface JobCardProps {
  as?: 'li' | 'section' | 'div';
  look?: JobCardLook;
  company: string;
  /** Shown whole however long the name is: the checked domain of a company not reviewed. */
  companyNote?: string | null;
  logo?: string | null;
  /** The name of the job: a link where it opens something. The whole card then opens it. */
  title: ReactNode;
  /** The heading the title is. Null: not a heading. */
  level?: 2 | 3 | null;
  /** Quiet words after the company: how old it is, when it was sent. */
  detail?: ReactNode;
  /** Pay and place, always in this order and these spots: `<JobFacts>`. */
  facts?: ReactNode;
  /** Badges: something out of the ordinary about this one. */
  flags?: ReactNode;
  /** `<Fit>`. It sits under the company's mark, so the figures line up down a list. */
  fit?: ReactNode;
  /** What the figure rests on, beside it. */
  reasons?: ReactNode;
  /** One short state at the end: a badge, a day. */
  status?: ReactNode;
  /** How far an application has got, step by step: a column of its own. */
  track?: ReactNode;
  actions?: ReactNode;
  /** The job opens beside the list on a wide screen: the actions move to the corner. */
  opensBeside?: boolean;
  isPicked?: boolean;
  'data-testid'?: string;
  'data-stage'?: string;
  'data-status'?: string;
}

/**
 * The one way a job is shown in a list, on every screen. Read from the top: what and who,
 * then pay and place, then how well it fits and why, then what to do. It lays itself out by
 * the width it is given, not by the width of the screen.
 */
export function JobCard({
  as: Tag = 'li',
  look = 'card',
  company,
  companyNote,
  logo,
  title,
  level = 2,
  detail,
  facts,
  flags,
  fit,
  reasons,
  status,
  track,
  actions,
  opensBeside,
  isPicked,
  ...data
}: JobCardProps) {
  const Title = level === null ? 'p' : (`h${level}` as const);
  return (
    <Tag
      {...data}
      className={styles.job}
      data-look={look}
      data-beside={opensBeside || undefined}
      data-picked={isPicked || undefined}
    >
      <div className={styles.body}>
        <div className={styles.mark}>
          <CompanyMark name={company} size={look === 'card' ? 'lg' : 'md'} logo={logo} />
        </div>
        <div className={styles.who}>
          <Title className={styles.title}>{title}</Title>
          <div className={styles.company}>
            <span className={styles.name}>{company}</span>
            {companyNote ? <span>{companyNote}</span> : null}
            {detail ? <span className={styles.detail}>{detail}</span> : null}
            {flags}
          </div>
        </div>
        {facts}
        {fit}
        {reasons ? <div className={styles.reasons}>{reasons}</div> : null}
        {status ? <div className={styles.status}>{status}</div> : null}
        {track ? <div className={styles.track}>{track}</div> : null}
        {/* Beside a track it is there even with nothing in it, so that the tracks stay in line. */}
        {actions || track ? <div className={styles.actions}>{actions}</div> : null}
      </div>
    </Tag>
  );
}

/** Pay first and strongest, then the place. A posting with no pay says so in the same spot. */
export function JobFacts({
  pay,
  place,
  kind,
}: {
  pay: MoneyRange | null;
  place: string;
  /** The kind of work, when it is not the usual full time. */
  kind?: string | null;
}) {
  return (
    <div className={styles.facts}>
      <p className={styles.pay} data-none={!pay || undefined}>
        {pay ? <Money {...pay} /> : 'Pay not stated'}
      </p>
      <p className={styles.place}>
        <Icon name="pin" size="sm" />
        <span>{place}</span>
      </p>
      {kind ? (
        <p className={styles.place}>
          <Icon name="briefcase" size="sm" />
          <span>{kind}</span>
        </p>
      ) : null}
    </div>
  );
}

const bandOf = (score: number) => (score >= 80 ? 'strong' : score >= 60 ? 'good' : 'part');
const WORD = { strong: 'Strong fit', good: 'Good fit', part: 'Partial fit' } as const;

/** How much of what could be compared lines up, out of 100: the figure, and what it means. */
export function Fit({ score }: { score: number }) {
  const band = bandOf(score);
  return (
    <div className={styles.fit} data-band={band} data-testid="match-score">
      <p>
        <span className="visually-hidden">Fit score </span>
        <b>{score}</b>
        <span className="visually-hidden"> of 100</span>
        <span aria-hidden="true">/100</span>
      </p>
      <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
        <rect width="100" height="4" />
        <rect width={score} height="4" />
      </svg>
      <p>{WORD[band]}</p>
    </div>
  );
}
