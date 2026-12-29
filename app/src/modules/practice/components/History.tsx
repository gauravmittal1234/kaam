import Link from 'next/link';
import { indiaDate, writeDay } from '@/lib/india-time';
import { QUALITIES, QUALITY_LABEL, shapeOf, type Row } from '../shape';
import { KIND_LABEL, type PracticeKind, type PracticeSession } from '../types';
import styles from './places.module.css';

const COLUMNS = 6;
const LISTED = 5;

interface Column {
  id: number;
  rows: Row[];
}
const share = (row: Row | undefined) => (row && row.of > 0 ? row.good / row.of : null);

/**
 * How the five things came along, one column for each practice, oldest first. A cell is filled
 * as far as the answers of that practice had it.
 */
export function History({ sessions }: { sessions: PracticeSession[] }) {
  const done = sessions.filter((session) => session.status !== 'open');
  const open = sessions.filter((session) => session.status === 'open');
  const columns = done
    .filter((session) => session.answers.some((answer) => answer.status === 'answered'))
    .slice(0, COLUMNS)
    .reverse()
    .map((session) => ({ id: session.id, rows: shapeOf(session) }));
  const isSample = columns.length === 0;
  return (
    <section className={styles.history} data-testid="practice-history">
      <header>
        <h2>{isSample ? 'What you will see' : 'Your practice'}</h2>
        <p>{isSample ? 'Example, not yours' : change(columns)}</p>
      </header>
      <Progress columns={isSample ? SAMPLE : columns} isSample={isSample} />
      {isSample ? <p className={styles.fine}>Each practice adds a column.</p> : null}
      {open.length + done.length > 0 ? (
        <ul>
          {[...open, ...done].slice(0, LISTED).map((session) => (
            <Session key={session.id} session={session} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Session({ session }: { session: PracticeSession }) {
  const isOpen = session.status === 'open';
  const main = session.answers.filter((answer) => !answer.isFollowUp);
  const answered = main.filter((answer) => answer.status === 'answered').length;
  return (
    <li>
      <Link href={`/prep/practice/${session.id}${isOpen ? '/live' : ''}`}>
        <b>{main.length === 1 ? main[0]?.question : KIND_LABEL[session.kind as PracticeKind]}</b>
        <small>
          {isOpen
            ? `${answered} of ${main.length} answered. Carry on`
            : [
                writeDay(indiaDate(session.createdAt)).replace(/ \d{4}$/, ''),
                `${answered} answered`,
                session.companyName,
                session.status === 'reviewing' ? 'Being read now' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
        </small>
      </Link>
    </li>
  );
}

/** The biggest step since the first of the shown ones, in words. Nothing better: only the count. */
function change(columns: Column[]): string {
  const [first, last] = [columns[0], columns.at(-1)];
  if (first && last && first !== last) {
    const best = QUALITIES.map((quality, index) => {
      const [was, is] = [share(first.rows[index]), share(last.rows[index])];
      return { quality, step: was === null || is === null ? 0 : is - was };
    }).sort((a, b) => b.step - a.step)[0];
    if (best && best.step > 0)
      return `Better since the first: ${QUALITY_LABEL[best.quality].toLowerCase()}`;
  }
  return columns.length === 1 ? 'One so far. Do another to compare.' : `The last ${columns.length}`;
}

function Progress({ columns, isSample }: { columns: Column[]; isSample: boolean }) {
  return (
    <table className={styles.progress} data-sample={isSample || undefined}>
      <caption className="visually-hidden">What your answers had, practice by practice</caption>
      <tbody>
        {QUALITIES.map((quality, index) => (
          <tr key={quality}>
            <th scope="row">{QUALITY_LABEL[quality]}</th>
            {columns.map(({ id, rows }, at) => {
              const row = rows[index];
              const part = share(row);
              return (
                <td key={id} data-last={at === columns.length - 1 || undefined}>
                  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                    <rect x="1" y="1" width="22" height="22" rx="4" data-part="box" />
                    {part ? (
                      <rect
                        x="1"
                        y={23 - 22 * part}
                        width="22"
                        height={22 * part}
                        rx="4"
                        data-part="had"
                      />
                    ) : null}
                  </svg>
                  <span className="visually-hidden">
                    {row && row.of > 0 ? `${row.good} of ${row.of}` : 'not measured'}
                  </span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const made = (id: number, good: [number, number, number, number, number]): Column => ({
  id,
  rows: QUALITIES.map((quality, index) => ({
    quality,
    marks: [],
    good: good[index] ?? 0,
    of: 5,
    words: 'Sometimes',
  })),
});
/** Made up, and said to be so. */
const SAMPLE: Column[] = [
  made(1, [3, 1, 0, 1, 2]),
  made(2, [4, 2, 1, 2, 2]),
  made(3, [4, 4, 2, 4, 3]),
  made(4, [5, 4, 4, 4, 4]),
];
