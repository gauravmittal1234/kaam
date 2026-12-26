import { Card, CardHeader } from '@/components/ui';
import { shortRupees } from '@/lib/rupees';
import { hostOfLink } from '@/lib/web-link';
import { formatDay, formatPay } from '@/modules/matching/format';
import { MIN_COMPANIES, MIN_POSTINGS, PAY_PERIOD_LABEL, type PayView } from '../types';
import { AddPayNote, RemovePayNote } from './PayNoteControls';
import styles from './pay.module.css';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What is known about pay for one role, and where each part comes from. Never an estimate. */
export function PayCard({ view, title = 'Pay' }: { view: PayView; title?: string }) {
  const { posted, range, noRange, licensed, notes } = view;
  const dates =
    range && formatDay(range.oldest) === formatDay(range.newest)
      ? `dated ${formatDay(range.newest)}`
      : range
        ? `dated ${formatDay(range.oldest)} to ${formatDay(range.newest)}`
        : '';
  return (
    <Card data-testid="pay-card">
      <CardHeader title={title} />
      <section className={styles.section}>
        <h3>This posting</h3>
        {posted ? (
          <>
            <p className={styles.figure}>{formatPay(posted)}</p>
            <p className={styles.small}>
              As stated in the company’s posting. We have not checked or adjusted it.
            </p>
          </>
        ) : (
          <>
            <p>The posting gives no pay range.</p>
            <p className={styles.small}>
              We do not estimate pay. Ask the company for the range before you invest time.
            </p>
          </>
        )}
      </section>

      <section className={styles.section} data-testid="similar-pay">
        <h3>Similar open roles</h3>
        {range ? (
          <>
            <p className={styles.figure}>
              {shortRupees(range.lowInr)} to {shortRupees(range.highInr)}{' '}
              {PAY_PERIOD_LABEL[range.period]}
            </p>
            <p className={styles.small}>
              The lowest and highest pay stated in {plural(range.postingCount, 'open posting')} at{' '}
              {plural(range.companyCount, 'company', 'companies')}, {dates}. {view.basis}. It is not
              an average, and it is not what this company has said it pays.
              {range.hasMonthly ? ' Monthly pay is counted as twelve months.' : ''}
            </p>
            <details className={styles.more}>
              <summary>See the postings</summary>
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
        ) : noRange?.reason === 'too_few' ? (
          <>
            <p>Not enough posted pay to compare.</p>
            <p className={styles.small}>
              {view.basis}: {plural(noRange.found, 'open posting')} on Rolish{' '}
              {noRange.found === 1 ? 'states' : 'state'} pay
              {noRange.found > 0 ? `, at ${plural(noRange.companies, 'company', 'companies')}` : ''}
              . We show a range from {MIN_POSTINGS} postings of the last 12 months, at{' '}
              {MIN_COMPANIES} or more companies.
            </p>
          </>
        ) : noRange?.reason === 'project' ? (
          <p className={styles.small}>
            A fee for one project depends on the work, so it is not compared with other roles.
          </p>
        ) : noRange?.reason === 'other_work' ? (
          <p className={styles.small}>
            This posting and your offer are not for the same kind of work, so similar postings would
            not be a fair comparison.
          </p>
        ) : (
          <p className={styles.small}>
            The posting does not say enough about the kind of work, level or place to compare it
            fairly.
          </p>
        )}
        {licensed ? (
          <p className={styles.small}>
            {licensed.sourceName}: {shortRupees(licensed.lowInr)} to {shortRupees(licensed.highInr)}{' '}
            a year, from {licensed.sampleSize} reports up to {formatDay(licensed.asOf)}.{' '}
            <PostingLink url={licensed.sourceUrl} title="Open the source" />
          </p>
        ) : null}
      </section>

      <section className={styles.section} data-testid="pay-notes">
        <h3>Figures you found</h3>
        {notes.length > 0 ? (
          <ul className={styles.postings}>
            {notes.map((note) => (
              <li key={note.id}>
                <strong>
                  {note.lowInr === note.highInr
                    ? shortRupees(note.lowInr)
                    : `${shortRupees(note.lowInr)} to ${shortRupees(note.highInr)}`}{' '}
                  {PAY_PERIOD_LABEL[note.period]}
                </strong>
                <span>
                  {note.source} · added {formatDay(note.addedAt)}
                </span>
                <RemovePayNote noteId={note.id} source={note.source} />
              </li>
            ))}
          </ul>
        ) : null}
        <p className={styles.small}>
          Only you see these. They are not mixed into the range above or shown to any company.
        </p>
        <AddPayNote roleId={view.roleId} />
      </section>
    </Card>
  );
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
