import Link from 'next/link';
import type { ReactNode } from 'react';
import { Fit } from '@/components/job-card';
import { Badge, CompanyMark, Money } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { CompanyLogos } from '@/modules/companies';
import { workText } from '@/lib/engagement';
import { fewDetails, formatDay, isOldPosting, postedShort, whereText } from '../format';
import type { MatchListItem } from '../types';
import { SaveButton } from './MatchActions';
import { ReasonList } from './Reasons';
import styles from './jobs.module.css';

/** The jobs they kept, side by side: the same line of every column says the same thing. */
export function ComparedJobs({
  items,
  now,
  logos,
  actionFor,
}: {
  items: MatchListItem[];
  now: Date;
  logos: CompanyLogos;
  actionFor: (item: MatchListItem) => ReactNode;
}) {
  // One scale for all the pay that is stated for a year in rupees. Other pay is only written.
  const yearly = (item: MatchListItem) =>
    item.pay?.currency === 'INR' && /^(year|annual)/i.test(item.pay.interval) ? item.pay : null;
  const most = Math.max(0, ...items.map((item) => yearly(item)?.max ?? yearly(item)?.min ?? 0));
  const best = Math.max(...items.map((item) => (item.isOutsidePreferences ? 0 : item.score)));
  return (
    // A part that scrolls has to be reachable by keyboard.
    <div className={styles.compare} role="region" aria-label="Your saved jobs" tabIndex={0}>
      <div className={styles.sides}>
        <div className={styles.names} aria-hidden="true">
          {['Pay', 'Fit', 'Place', 'Kind of work', 'Posted', 'Worth knowing'].map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <ul>
          {items.map((item) => {
            const pay = yearly(item);
            const low = pay ? (pay.min ?? pay.max ?? 0) : 0;
            const high = pay ? (pay.max ?? pay.min ?? 0) : 0;
            return (
              <li
                key={item.roleId}
                className={styles.column}
                data-testid="match-row"
                data-best={
                  (!item.isOutsidePreferences && item.score === best && items.length > 1) ||
                  undefined
                }
              >
                <header>
                  <CompanyMark name={item.companyName} size="lg" logo={logos.get(item.companyId)} />
                  <SaveButton roleId={item.roleId} title={item.title} state={item.state} iconOnly />
                </header>
                <h2>
                  <Link href={`/matches/${item.roleId}`}>{item.title}</Link>
                </h2>
                <p className={styles.quiet}>
                  {shownName(item.companyName)}
                  {item.unreviewedDomain ? ` (${item.unreviewedDomain})` : ''}
                </p>
                <dl>
                  <div>
                    <dt>Pay</dt>
                    <dd>
                      {item.pay ? <Money {...item.pay} /> : <span>Not stated</span>}
                      <svg aria-hidden="true" width="100%" height="8">
                        <rect width="100%" height="8" rx="4" className={styles.track} />
                        {pay && most > 0 ? (
                          <rect
                            x={`${Math.round((low / most) * 90)}%`}
                            width={`${Math.max(3, Math.round(((high - low) / most) * 90))}%`}
                            height="8"
                            rx="4"
                            className={styles.fill}
                          />
                        ) : null}
                      </svg>
                    </dd>
                  </div>
                  <div>
                    <dt>Fit</dt>
                    <dd>
                      {item.isOutsidePreferences ? (
                        <Badge tone="amber">Outside your preferences</Badge>
                      ) : (
                        <>
                          <Fit
                            score={item.score}
                            isThin={
                              fewDetails({ pay: item.pay, reasons: item.topReasons }) !== null
                            }
                          />
                        </>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Place</dt>
                    <dd>{whereText(item.cities, item.remote, item.isInIndia)}</dd>
                  </div>
                  <div>
                    <dt>Kind of work</dt>
                    <dd>{workText(item) || 'Not stated'}</dd>
                  </div>
                  <div>
                    <dt>Posted</dt>
                    <dd>
                      {item.isAddedByYou
                        ? item.savedFrom
                          ? `Saved from ${item.savedFrom}`
                          : 'Added by you'
                        : (postedShort(item.postedAt, now) ?? 'No date given')}
                      {isOldPosting(item.postedAt, now) ? ', may be filled' : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Worth knowing</dt>
                    <dd>
                      <ReasonList reasons={item.topReasons} isBrief />
                    </dd>
                  </div>
                </dl>
                <footer>
                  {item.isCompanyReviewed ? (
                    actionFor(item)
                  ) : (
                    <Badge tone="amber">Company not reviewed</Badge>
                  )}
                </footer>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** What they put aside: a line each, and the way back. */
export function DismissedJobs({ items, logos }: { items: MatchListItem[]; logos: CompanyLogos }) {
  return (
    <ul className={styles.aside} aria-label="Jobs that are not for you">
      {items.map((item) => (
        <li key={item.roleId} data-testid="match-row">
          <CompanyMark name={item.companyName} size="sm" logo={logos.get(item.companyId)} />
          <h2>
            <Link href={`/matches/${item.roleId}`}>{item.title}</Link>
          </h2>
          <p>
            {shownName(item.companyName)}
            <span>{item.postedAt ? ` · Posted ${formatDay(item.postedAt)}` : ''}</span>
          </p>
          <SaveButton roleId={item.roleId} title={item.title} state={item.state} />
        </li>
      ))}
    </ul>
  );
}
