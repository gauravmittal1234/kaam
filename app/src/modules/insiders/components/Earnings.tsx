import Link from 'next/link';
import { Icon } from '@/components/ui';
import { INSIDER_SHARE_PERCENT, formatPaise, SESSION_KINDS } from '../constants';
import type { Earnings, Statement, StatementLine } from '../earnings';
import { formatDate, formatWhen, indiaDateOf } from '../schedule';
import { PayoutDetails, PrintStatement } from './PayoutDetails';
import styles from './earnings.module.css';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** "2026-12" as "December 2026". */
export const monthName = (month: string): string =>
  `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** When the money goes, or the one thing that stops it. */
function whatNext({ mode, balancePaise, block, details, nextPayday }: Earnings): string {
  const monday = `${formatDate(indiaDateOf(nextPayday))} from 10:00 am`;
  if (balancePaise < 0) {
    return 'More was taken back than was left. Your next sessions make it even first.';
  }
  if (block === 'sending')
    return 'Your last payout is on its way. We write to you when it is there.';
  if (balancePaise === 0) {
    return 'A session is added a day after it took place, or as soon as the candidate says how it went.';
  }
  if (block === 'suspended') return 'It waits while a person at Rolish looks at your profile.';
  if (block === 'no_details') return 'Tell us where to send it, and it goes out.';
  if (block === 'failed') return 'Your bank did not take the last payout. Check where it goes.';
  if (mode === 'off') return 'Payouts are not open yet. It stays yours until they are.';
  return block === 'new_details' && details
    ? `It goes to your new details after ${formatWhen(details.usableFrom)}.`
    : `It goes out on ${monday}.`;
}

export function EarningsView({
  earnings,
  statement,
}: {
  earnings: Earnings;
  statement: Statement | null;
}) {
  const { mode, balancePaise, coming, details } = earnings;
  return (
    <>
      <section className={styles.field} aria-label="Your balance">
        <div className={styles.sum}>
          <h1>In your balance</h1>
          <b data-testid="payout-balance">{formatPaise(balancePaise)}</b>
          <p>{whatNext(earnings)}</p>
          {coming.sessions > 0 ? (
            <small>
              {formatPaise(coming.payoutPaise)} more once{' '}
              {coming.sessions === 1
                ? 'your booked session is'
                : `your ${coming.sessions} booked sessions are`}{' '}
              settled.
            </small>
          ) : null}
          {mode === 'stand_in' ? (
            <small>Payments are being tested. No money is behind these amounts.</small>
          ) : null}
        </div>
        <PayoutDetails
          details={
            details && {
              kind: details.kind,
              shown: details.shown,
              from: earnings.block === 'new_details' ? formatWhen(details.usableFrom) : null,
            }
          }
        />
      </section>
      <Share statement={statement} />
      <StatementView statement={statement} months={earnings.months} />
    </>
  );
}

const WIDE = 600;
/** The month's money as one bar. Before there is any: the usual price of a short session. */
function Share({ statement }: { statement: Statement | null }) {
  const usual = SESSION_KINDS[0];
  const isReal = statement !== null && statement.paidPaise > 0;
  const of = isReal
    ? {
        paid: statement.paidPaise,
        you: statement.earnedPaise,
        rolish: statement.rolishPaise,
        back: statement.refundPaise,
      }
    : {
        paid: usual.pricePaise,
        you: usual.payoutPaise,
        rolish: usual.pricePaise - usual.payoutPaise,
        back: 0,
      };
  const parts = [
    { to: 'you', name: 'You', paise: of.you },
    { to: 'rolish', name: 'Rolish', paise: of.rolish },
    { to: 'back', name: 'Back to candidates', paise: of.back },
  ].filter(({ paise }) => paise > 0);
  const total = parts.reduce((sum, { paise }) => sum + paise, 0) || 1;
  let left = 0;
  return (
    <section className={styles.share} aria-labelledby="share">
      <div>
        <h2 id="share">
          {isReal
            ? `Candidates paid ${formatPaise(of.paid)}`
            : `Of ${formatPaise(of.paid)}, ${formatPaise(of.you)} is yours`}
        </h2>
        <p>
          You keep {INSIDER_SHARE_PERCENT}% of the price. Payment fees and tax on the sale come out
          of Rolish’s part.
        </p>
      </div>
      <div>
        <svg viewBox={`0 0 ${WIDE} 56`} preserveAspectRatio="none" aria-hidden="true">
          {parts.map(({ to, paise }, index) => {
            const x = left;
            const width = (paise / total) * WIDE;
            left += width;
            return (
              <rect
                key={to}
                data-to={to}
                x={x}
                width={Math.max(2, width - (index < parts.length - 1 ? 4 : 0))}
                height="56"
                rx="6"
              />
            );
          })}
        </svg>
        <dl>
          {parts.map(({ to, name, paise }) => (
            <div key={to} data-to={to}>
              <dt>{name}</dt>
              <dd>{formatPaise(paise)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function wordsOf(line: StatementLine): { title: string; text: string } {
  switch (line.kind) {
    case 'payout':
      return { title: 'Sent to you', text: `Payout ${line.id}` };
    case 'payout_back':
      return { title: 'Came back from your bank', text: `Payout ${line.id}` };
    case 'change':
      return {
        title: `Session ${line.id}, corrected`,
        text: 'A person at Rolish changed the amounts',
      };
    default:
      return {
        title: `Session ${line.id}`,
        text: `${formatPaise(line.paidPaise)} paid${line.refundPaise > 0 ? `, ${formatPaise(line.refundPaise)} given back` : ''}, ${formatPaise(line.rolishPaise)} to Rolish`,
      };
  }
}

/** One month, line by line. It opens and closes with the balance, so that it can be added up. */
export function StatementView({
  statement,
  months,
}: {
  statement: Statement | null;
  months: string[];
}) {
  if (!statement) {
    return (
      <section className={styles.statement} aria-labelledby="statement">
        <h2 id="statement">Statement</h2>
        <p className={styles.empty}>
          Each session and each payout is listed here by month, to print or keep.
        </p>
      </section>
    );
  }
  const { month, lines, openedPaise, closedPaise } = statement;
  return (
    <section className={styles.statement} aria-labelledby="statement" data-testid="statement">
      <header>
        <h2 id="statement">Statement, {monthName(month)}</h2>
        <PrintStatement />
      </header>
      {months.length > 1 ? (
        <nav className={styles.months} aria-label="Months">
          {months.map((one) => (
            <Link
              key={one}
              href={`/insiders/earnings?month=${one}`}
              aria-current={one === month ? 'page' : undefined}
              scroll={false}
            >
              {monthName(one)}
            </Link>
          ))}
        </nav>
      ) : null}
      <ul className={styles.lines}>
        <li data-plain>
          <time />
          <b>Balance at the start</b>
          <data value={openedPaise}>{formatPaise(openedPaise)}</data>
        </li>
        {lines.map((line, index) => {
          const { title, text } = wordsOf(line);
          const isSession = line.kind === 'session' || line.kind === 'change';
          return (
            <li key={index}>
              <time dateTime={line.at.toISOString()}>{formatDate(indiaDateOf(line.at))}</time>
              <div>
                <b>
                  {isSession ? <Link href={`/insiders/sessions/${line.id}`}>{title}</Link> : title}
                </b>
                <p>
                  <span className={styles.when}>{formatDate(indiaDateOf(line.at))}. </span>
                  {text}
                </p>
              </div>
              <data value={line.amountPaise} data-up={line.amountPaise > 0 || undefined}>
                {line.amountPaise > 0 ? '+' : ''}
                {formatPaise(line.amountPaise)}
              </data>
            </li>
          );
        })}
        <li data-end>
          <time />
          <b>Balance at the end</b>
          <data value={closedPaise}>{formatPaise(closedPaise)}</data>
        </li>
      </ul>
      <p className={styles.note}>
        <Icon name="info" size="sm" /> A record of what Rolish owes and sent you. It is not a tax
        document.
      </p>
    </section>
  );
}
