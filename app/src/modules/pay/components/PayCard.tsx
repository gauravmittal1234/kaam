import { Card, CardHeader } from '@/components/ui';
import { shortRupees } from '@/lib/rupees';
import { hostOfLink } from '@/lib/web-link';
import { formatDay, formatPay } from '@/modules/matching/format';
import {
  MIN_COMPANIES,
  MIN_POSTINGS,
  PAY_PERIOD_LABEL,
  type PayRange,
  type PayView,
} from '../types';
import { PayNotes } from './PayNoteControls';
import styles from './pay.module.css';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What is known about pay for one role, and where each part comes from. Never an estimate. */
export function PayCard({ view, title = 'Pay' }: { view: PayView; title?: string }) {
  const { posted, range, licensed, notes } = view;
  return (
    <Card data-testid="pay-card">
      <CardHeader title={title} />
      <div className={styles.posted}>
        <p className={posted ? styles.figure : styles.none}>
          {posted ? formatPay(posted) : 'Not stated'}
        </p>
        <p className={styles.small}>
          {posted
            ? 'Posted by the company. We have not checked it.'
            : 'We never estimate pay. Ask the company for the range early.'}
        </p>
      </div>

      <section className={styles.section} data-testid="similar-pay" aria-label="Similar open roles">
        {range ? (
          <>
            <h3>Similar open roles</h3>
            <p className={styles.range}>
              {shortRupees(range.lowInr)} to {shortRupees(range.highInr)}{' '}
              {PAY_PERIOD_LABEL[range.period]}
            </p>
            <details className={styles.more}>
              <summary>
                Lowest and highest in {plural(range.postingCount, 'posting')} at{' '}
                {plural(range.companyCount, 'company', 'companies')}
              </summary>
              <p className={styles.small}>
                {view.basis}, {datesOf(range)}. Not an average, and not what this company has said
                it pays.{range.hasMonthly ? ' Monthly pay is counted as twelve months.' : ''}
              </p>
              <ul className={styles.postings}>
                {range.postings.map((posting) => (
                  <li key={posting.roleId}>
                    <PostingLink url={posting.url} title={posting.title} />
                    <span>
                      {posting.companyName} · {formatPay(posting.pay)}
                    </span>
                    <span>
                      {posting.isDateFirstSeen ? 'First seen' : 'Posted'}{' '}
                      {formatDay(posting.datedAt)}
                    </span>
                  </li>
                ))}
              </ul>
              {range.postingCount > range.postings.length ? (
                <p className={styles.small}>
                  The newest {range.postings.length} of {range.postingCount}.
                </p>
              ) : null}
            </details>
          </>
        ) : (
          <p className={styles.small}>{noRangeText(view)}</p>
        )}
        {licensed ? (
          <p className={styles.small}>
            {licensed.sourceName}: {shortRupees(licensed.lowInr)} to {shortRupees(licensed.highInr)}{' '}
            a year, from {licensed.sampleSize} reports up to {formatDay(licensed.asOf)}.{' '}
            <PostingLink url={licensed.sourceUrl} title="Open the source" />
          </p>
        ) : null}
      </section>

      <section className={styles.notes} data-testid="pay-notes" aria-label="Figures you found">
        <PayNotes
          roleId={view.roleId}
          notes={notes.map((note) => ({
            id: note.id,
            figure: `${
              note.lowInr === note.highInr
                ? shortRupees(note.lowInr)
                : `${shortRupees(note.lowInr)} to ${shortRupees(note.highInr)}`
            } ${PAY_PERIOD_LABEL[note.period]}`,
            source: note.source,
            addedOn: formatDay(note.addedAt),
          }))}
        />
      </section>
    </Card>
  );
}

function datesOf(range: PayRange): string {
  const [from, to] = [formatDay(range.oldest), formatDay(range.newest)];
  return from === to ? `dated ${to}` : `dated ${from} to ${to}`;
}

/** Why there is nothing to compare with, in one line. */
function noRangeText({ noRange, basis }: PayView): string {
  switch (noRange?.reason) {
    case 'too_few':
      return `Not enough posted pay to compare. ${basis}: ${noRange.found} open ${
        noRange.found === 1 ? 'posting states' : 'postings state'
      } pay. We compare from ${MIN_POSTINGS}, at ${MIN_COMPANIES} companies.`;
    case 'project':
      return 'A fee for one project depends on the work, so it is not compared with other roles.';
    case 'other_work':
      return 'This posting and your offer are for different kinds of work, so we do not compare them with similar postings.';
    default:
      return 'The posting says too little about the work, level or place to compare it fairly.';
  }
}

function PostingLink({ url, title }: { url: string; title: string }) {
  const host = hostOfLink(url);
  // Text from outside that is not a web address is shown as text, never as a link.
  if (!host) return <strong>{title}</strong>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {title}
      <span className="visually-hidden"> (opens {host} in a new tab)</span>
    </a>
  );
}
