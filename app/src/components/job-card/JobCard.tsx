import type { ReactNode } from 'react';
import { CompanyMark } from '@/components/ui';
import { writeMoney, type MoneyRange } from '@/lib/rupees';
import { shownName } from '@/lib/shown-name';
import styles from './job-card.module.css';

/**
 * card: stands on its own, in a list of jobs to choose from.
 * row: one of a few inside a card that has its own title, in columns where there is room.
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
  place?: string | null;
  /** The kind of work, when it is not the usual full time. */
  kind?: string | null;
  /** Quiet words at the end of the company's line: how old it is, when it was sent. */
  detail?: ReactNode;
  /** The detail says more than one thing: it may take a second line. */
  hasLongDetail?: boolean;
  /** One more quiet thing on that line, said in full: "Few details in the post". */
  note?: string | null;
  /** The clearest thing after the title. Null: the posting gives none. Left out: not the subject. */
  pay?: MoneyRange | null;
  /** `<Fit>`: the verdict, at the edge of the line with the pay. */
  fit?: ReactNode;
  /** Strongest first. In a row without pay the first one takes the place of the pay. */
  reasons?: ReactNode[];
  /** Why it cannot go today, where it is one of a few: under the pay, or under the reason there. */
  wait?: ReactNode;
  /** Where it stands, or something to know about it: a badge, or a few words. */
  status?: ReactNode;
  /** How far an application has got, step by step. */
  track?: ReactNode;
  actions?: ReactNode;
  /** A line of its own under everything. */
  foot?: ReactNode;
  /** The job opens beside the list on a wide screen: the main step is there. */
  opensBeside?: boolean;
  isPicked?: boolean;
  'data-testid'?: string;
  'data-stage'?: string;
  'data-status'?: string;
}

/**
 * The one way a job is shown in a list, on every screen. Four lines: what it is; who, where
 * and how old; the pay and the verdict; the strongest reason and what to do. It lays itself
 * out by the width it is given, not by the width of the screen.
 */
export function JobCard({
  as: Tag = 'li',
  look = 'card',
  company,
  companyNote,
  logo,
  title,
  level = 2,
  place,
  kind,
  detail,
  hasLongDetail,
  note,
  pay,
  fit,
  reasons = [],
  wait,
  status,
  track,
  actions,
  foot,
  opensBeside,
  isPicked,
  ...data
}: JobCardProps) {
  const Title = level === null ? 'p' : (`h${level}` as const);
  // On a card every fact has a line of its own, also when there is none to give: cards beside
  // each other then line up.
  const isPayLine = look === 'card' && pay !== undefined;
  const lead = pay ? (
    <Pay {...pay} />
  ) : isPayLine ? (
    <p className={styles.noAmount}>Pay not stated</p>
  ) : (
    reasons[0]
  );
  const rest = pay || isPayLine ? reasons : reasons.slice(1);
  // With neither, the badge starts that line, so that no line holds the verdict alone.
  const isStatusHigh = !lead && Boolean(fit) && look === 'card';
  const badge = status ? <div className={styles.status}>{status}</div> : null;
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
          <div
            className={styles.meta}
            data-long={Boolean(companyNote || kind || hasLongDetail || note) || undefined}
          >
            <span className={styles.name}>{shownName(company)}</span>
            {companyNote ? <span className={styles.domain}>{companyNote}</span> : null}
            {place ? <span className={styles.place}>{place}</span> : null}
            {kind ? <span>{kind}</span> : null}
            {detail ? <span className={styles.more}>{detail}</span> : null}
            {pay === null && !isPayLine ? (
              <span className={styles.noPay}>Pay not stated</span>
            ) : null}
            {note ? <span data-testid="few-details">{note}</span> : null}
          </div>
        </div>
        {lead || wait || fit ? (
          <div className={styles.first}>
            {lead || wait ? (
              <div className={styles.lead}>
                {lead}
                {wait}
              </div>
            ) : null}
            {isStatusHigh ? badge : null}
            {fit}
          </div>
        ) : null}
        {rest.length > 0 || (badge && !isStatusHigh) || track || actions ? (
          <div className={styles.last}>
            {rest.length > 0 ? <div className={styles.reasons}>{rest}</div> : null}
            {track ? <div className={styles.track}>{track}</div> : null}
            {isStatusHigh ? null : badge}
            {/* Beside a track it is there even with nothing in it, so that the tracks line up. */}
            {actions || track ? <div className={styles.actions}>{actions}</div> : null}
          </div>
        ) : null}
        {foot ? <div className={styles.foot}>{foot}</div> : null}
      </div>
    </Tag>
  );
}

/** What the amount is for, where there is little room. The full words are still read out. */
const SHORT: Record<string, string> = {
  year: '/yr',
  month: '/mo',
  week: '/wk',
  day: '/day',
  hour: '/hr',
};

/** The amount large, and what it is for beside it: "₹45 to 60 lakh" and "a year". */
function Pay({ interval, ...range }: MoneyRange) {
  // A row has room for the amount. That no period was given is said on the job itself.
  const { text, exact } = writeMoney({
    ...range,
    interval: interval === 'unstated' ? null : (interval ?? null),
  });
  const [, amount = text, per = ''] = /^(.+?)( an? [a-z]+)$/.exec(text) ?? [];
  const shown = (
    <>
      <b>{amount}</b>
      {per ? (
        <span className={styles.per} data-short={SHORT[per.split(' ').at(-1) ?? '']}>
          <span>{per}</span>
        </span>
      ) : null}
    </>
  );
  // More than a line has room for beside the verdict, at full size.
  const isLong = text.length > 24 || undefined;
  if (!exact) {
    return (
      <p className={styles.pay} data-long={isLong}>
        {shown}
      </p>
    );
  }
  return (
    <p className={styles.pay} data-long={isLong} title={exact}>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">{exact}</span>
    </p>
  );
}

const bandOf = (score: number) => (score >= 80 ? 'strong' : score >= 60 ? 'good' : 'part');
const WORD = {
  strong: 'Strong fit',
  good: 'Good fit',
  part: 'Partial fit',
  thin: 'Few details',
} as const;

/**
 * How much of what could be compared lines up, out of 100, and what it means. The number alone
 * picks the word, so that two jobs beside each other never contradict it. Where the posting says
 * too little to compare much, that is said in place of the word: no strong fit on thin evidence.
 */
export function Fit({ score, isThin = false }: { score: number; isThin?: boolean }) {
  const band = isThin ? 'thin' : bandOf(score);
  return (
    <p className={styles.fit} data-band={band} data-testid="match-score">
      <span className="visually-hidden">Fit score </span>
      <b>{score}</b>
      <span className="visually-hidden"> of 100: </span>
      <span className={styles.word}>{WORD[band]}</span>
    </p>
  );
}

/** The shape of a list of job cards on its way. */
export function JobCardSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className={styles.waiting} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles.job} data-look="card">
          <div className={styles.body}>
            <div className={styles.mark}>
              <i />
            </div>
            <div className={styles.who}>
              <i />
              <i />
            </div>
            <div className={styles.first}>
              <i />
              <i />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
