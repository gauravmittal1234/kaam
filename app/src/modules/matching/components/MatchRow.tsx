import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, CompanyMark, Money } from '@/components/ui';
import { engagementText } from '@/lib/engagement';
import { isOldPosting, postedAgo, whereText } from '../format';
import type { MatchListItem } from '../types';
import { NotForMeButton, SaveButton } from './MatchActions';
import { PickLink } from './PickLink';
import { ReasonList } from './Reasons';
import styles from './matches.module.css';

/** One role in a list. `brief` is for Home: no reasons and no buttons. */
export function MatchRow({
  item,
  now,
  action,
  brief,
  pane,
  logo,
}: {
  item: MatchListItem;
  now: Date;
  /** The next step for this role. On a phone it is on the page of the role only. */
  action?: ReactNode;
  brief?: boolean;
  /** In the list with a job open beside it: where a click goes, and whether this is the one. */
  pane?: { href: string; isPicked: boolean };
  logo?: string | null;
}) {
  const where = [
    whereText(item.cities, item.remote),
    // Full time is what people expect; anything else is said up front.
    item.engagement && item.engagement !== 'full_time'
      ? engagementText(item.engagement, item.contractMonths)
      : null,
    item.fundingStage,
  ].filter(Boolean);
  return (
    <li
      className={styles.row}
      data-brief={brief || undefined}
      data-scored={!item.isOutsidePreferences || undefined}
      data-picked={pane?.isPicked || undefined}
      data-testid="match-row"
    >
      <CompanyMark name={item.companyName} size={brief ? 'md' : 'lg'} logo={logo} />
      <div className={styles.rowMain}>
        <h2 className={styles.rowTitle}>
          {pane ? (
            <PickLink
              href={`/matches/${item.roleId}`}
              paneHref={pane.href}
              isPicked={pane.isPicked}
            >
              {item.title}
            </PickLink>
          ) : (
            <Link href={`/matches/${item.roleId}`}>{item.title}</Link>
          )}
        </h2>
        <p className={styles.rowCompany}>
          {item.unreviewedDomain
            ? `${item.companyName} (${item.unreviewedDomain})`
            : item.companyName}
        </p>
        <p className={styles.rowMeta}>
          {where.join(' · ')} · {postedAgo(item.postedAt, now)}
          {isOldPosting(item.postedAt, now) ? ', may be filled' : ''}
        </p>
        <p className={styles.rowMeta}>
          {item.pay ? (
            <span className={styles.pay}>
              <Money {...item.pay} />
            </span>
          ) : (
            'Pay not stated'
          )}
        </p>
        {!item.isCompanyReviewed ? (
          <p className={styles.rowBadge}>
            <Badge tone="amber">Company not reviewed</Badge>
          </p>
        ) : null}
      </div>
      {item.isOutsidePreferences ? null : <Score score={item.score} />}
      {brief ? null : (
        <>
          <div className={styles.rowIcons}>
            <SaveButton roleId={item.roleId} title={item.title} state={item.state} iconOnly />
            {item.state === 'dismissed' ? null : (
              <NotForMeButton roleId={item.roleId} title={item.title} iconOnly />
            )}
          </div>
          <div className={styles.rowMore}>
            <ReasonList reasons={item.topReasons} isBrief />
            {action ? <div className={styles.rowActions}>{action}</div> : null}
          </div>
        </>
      )}
    </li>
  );
}

/** The ring's colour says how good a fit it is; the number always says it too. */
const bandOf = (score: number) => (score >= 85 ? 'strong' : score >= 70 ? 'good' : 'low');

const RADIUS = 20;
const AROUND = 2 * Math.PI * RADIUS;

/** The fit score: how much of what could be compared lines up, out of 100. */
export function Score({ score, size = 'md' }: { score: number; size?: 'md' | 'lg' }) {
  return (
    <span
      className={styles.score}
      data-size={size}
      data-band={bandOf(score)}
      data-testid="match-score"
    >
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r={RADIUS} />
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          transform="rotate(-90 24 24)"
          strokeDasharray={`${((AROUND * score) / 100).toFixed(1)} ${AROUND.toFixed(1)}`}
        />
      </svg>
      <span className="visually-hidden">Fit score </span>
      <b className="num">{score}</b>
      <span className={styles.scoreWord}>
        <span className="visually-hidden"> of 100</span>
        <span aria-hidden="true">fit</span>
      </span>
    </span>
  );
}
