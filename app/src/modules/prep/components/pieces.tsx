import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui';
import { hostOfLink, isPlainHttpsLink } from '@/lib/web-link';
import type { Part } from '../parts';
import type { Anchor, CompanyBrief, Fact, FactKind, Point, PrepSource, PrepView } from '../types';
import styles from './prep.module.css';

/**
 * The pieces every part of a pack is made of. Every statement about the company carries the
 * numbers of its sources, and every line written for the candidate says what it rests on.
 */

export type Ready = NonNullable<PrepView['ready']>;

const FACT_LABEL: Record<FactKind, { text: string; tone: BadgeTone }> = {
  reported: { text: 'Reported', tone: 'green' },
  management: { text: 'Company says', tone: 'indigo' },
  press: { text: 'Press', tone: 'neutral' },
  estimate: { text: 'Estimate', tone: 'amber' },
};
/** The numbers of every source a part cites, in order. */
export function numbersIn(part: Part, ready: Ready): number[] {
  const { pack, brief } = ready;
  const content = {
    start: pack.start,
    company: brief,
    questions: pack.questions,
    ask: pack.ask,
    practice: pack.practice,
    sources: null,
  }[part];
  const found = new Set<number>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (value === null || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'sources' && Array.isArray(item)) {
        for (const number of item) if (typeof number === 'number') found.add(number);
      } else walk(item);
    }
  };
  walk(content);
  return [...found].sort((a, b) => a - b);
}

/** At the end of a part: the pages behind its numbers. */
export function CitedHere({ numbers, sources }: { numbers: number[]; sources: PrepSource[] }) {
  const known = numbers.flatMap((number) => {
    const source = sources[number - 1];
    return source && isPlainHttpsLink(source.url) ? [{ number, source }] : [];
  });
  if (known.length === 0) return null;
  return (
    <details className={styles.cited}>
      <summary>Sources for this part ({known.length})</summary>
      <ol>
        {known.map(({ number, source }) => (
          <li key={number} value={number}>
            <SourceLink source={source} />
          </li>
        ))}
      </ol>
    </details>
  );
}

export function SourceLink({ source }: { source: PrepSource }) {
  return (
    <>
      {isPlainHttpsLink(source.url) ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {source.title || hostOfLink(source.url)}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      ) : (
        source.title
      )}
      <span className={styles.from}>{hostOfLink(source.url)}</span>
    </>
  );
}

export interface Cite {
  prepId: number;
  sources: PrepSource[];
}

/** The numbers after a statement. Each opens the page it came from. */
export function Cites({ numbers, cite }: { numbers: number[]; cite: Cite }) {
  const known = [...new Set(numbers)].flatMap((number) => {
    const source = cite.sources[number - 1];
    return source && isPlainHttpsLink(source.url) ? [{ number, source }] : [];
  });
  if (known.length === 0) return null;
  return (
    <span className={styles.cites}>
      {known.map(({ number, source }) => (
        <a
          key={number}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`${source.title || 'Source'} (${hostOfLink(source.url)})`}
        >
          <span className={styles.card} aria-hidden="true">
            <b>{source.title || 'Source'}</b>
            {hostOfLink(source.url)}
          </span>
          <span className="visually-hidden">Source </span>
          {number}
          <span className="visually-hidden">, {hostOfLink(source.url)}, opens in a new tab</span>
        </a>
      ))}
    </span>
  );
}

const QUOTED = { cv: 'your resume', job: 'the job' } as const;

/** The line something rests on, copied from the resume or the job. Closed until it is asked for. */
function Quote({ from, quote }: { from: 'cv' | 'job'; quote: string }) {
  return (
    <details className={styles.quote}>
      <summary>From {QUOTED[from]}</summary>
      <p>“{quote}”</p>
    </details>
  );
}

/** What a question rests on. The resume and the job are quoted; the company is cited. */
export function Basis({
  anchor,
  cite,
  isTucked,
}: {
  anchor: Anchor;
  cite: Cite;
  isTucked?: boolean;
}) {
  if (anchor.from === 'company') {
    return (
      <p className={styles.basis}>
        From what is known about the company <Cites numbers={anchor.sources} cite={cite} />
      </p>
    );
  }
  if (isTucked) return <Quote from={anchor.from} quote={anchor.quote} />;
  return (
    <p className={styles.basis}>
      {anchor.from === 'cv' ? 'Your resume' : 'The job'}: “{anchor.quote}”
    </p>
  );
}

const SHOWN_FIRST = 3;

/** `isShort`: the first three, and the rest behind "Show all". */
export function Points({
  points,
  cite,
  isShort,
  isOrdered,
}: {
  points: Point[];
  cite: Cite;
  isShort?: boolean;
  /** To be said in this order. */
  isOrdered?: boolean;
}) {
  if (points.length === 0) return null;
  const cut = isShort ? Math.min(SHOWN_FIRST, points.length) : points.length;
  const List = isOrdered ? 'ol' : 'ul';
  const list = (some: Point[]) => (
    <List className={styles.points}>
      {some.map((point, index) => (
        <li key={index}>
          {point.text} <Cites numbers={point.sources} cite={cite} />
          {(point.from === 'cv' || point.from === 'job') && point.quote ? (
            <Quote from={point.from} quote={point.quote} />
          ) : null}
        </li>
      ))}
    </List>
  );
  return (
    <>
      {list(points.slice(0, cut))}
      {cut < points.length ? (
        <details className={styles.rest}>
          <summary>
            <span data-when="closed">Show all {points.length}</span>
            <span data-when="open">Show fewer</span>
          </summary>
          {list(points.slice(cut))}
        </details>
      ) : null}
    </>
  );
}

export function Facts({ facts, cite }: { facts: Fact[]; cite: Cite }) {
  return (
    <ul className={styles.facts}>
      {facts.map((fact, index) => (
        <li key={index}>
          <p className={styles.body}>
            {fact.text} <Cites numbers={fact.sources} cite={cite} />
          </p>
          <p className={styles.meta}>
            <Badge tone={FACT_LABEL[fact.kind].tone}>{FACT_LABEL[fact.kind].text}</Badge>
            {fact.when}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function MoneyTable({ table, cite }: { table: CompanyBrief['moneyTable']; cite: Cite }) {
  if (table.rows.length === 0 || table.periods.length === 0) return null;
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Figures by period">
      <table className={styles.table}>
        <caption>
          {table.unit} <Cites numbers={table.sources} cite={cite} />
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Figure</span>
            </th>
            {table.periods.map((period, index) => (
              <th key={index} scope="col">
                {period}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              <th scope="row">{row.label}</th>
              {table.periods.map((_period, column) => (
                <td key={column}>{row.values[column] || 'Not found'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface BlockProps {
  title: string;
  subtitle?: ReactNode;
  /** Nothing is drawn. */
  isEmpty?: boolean;
  testId?: string;
  children: ReactNode;
}

/** One titled piece of a part. */
export function Block({ title, subtitle, isEmpty = false, testId, children }: BlockProps) {
  if (isEmpty) return null;
  return (
    <section className={styles.block} data-testid={testId}>
      <h2>{title}</h2>
      {subtitle ? <p className={styles.blockSub}>{subtitle}</p> : null}
      {children}
    </section>
  );
}

export const Section = ({ children }: { children: ReactNode }) => (
  <div className={styles.item}>{children}</div>
);
