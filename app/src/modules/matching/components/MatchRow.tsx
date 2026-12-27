import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui';
import { engagementText } from '@/lib/engagement';
import { postedAgo, whereText } from '../format';
import type { MatchListItem } from '../types';
import { MatchButtons } from './MatchActions';
import { ReasonList } from './Reasons';
import styles from './matches.module.css';

export function MatchRow({
  item,
  now,
  action,
}: {
  item: MatchListItem;
  now: Date;
  /** One more thing to do with this role, shown beside save and dismiss. */
  action?: ReactNode;
}) {
  const meta = [
    item.unreviewedDomain ? `${item.companyName} (${item.unreviewedDomain})` : item.companyName,
    whereText(item.cities, item.remote),
    // Full time is what people expect; anything else is said up front.
    item.engagement && item.engagement !== 'full_time'
      ? engagementText(item.engagement, item.contractMonths)
      : null,
    item.fundingStage,
    postedAgo(item.postedAt, now),
  ].filter(Boolean);
  return (
    <li className={styles.row} data-testid="match-row">
      <div className={styles.rowMain}>
        <h2 className={styles.rowTitle}>
          <Link href={`/matches/${item.roleId}`}>{item.title}</Link>
        </h2>
        <p className={styles.rowMeta}>{meta.join(' · ')}</p>
        {!item.isCompanyReviewed ? <Badge tone="amber">Company not reviewed</Badge> : null}
        <ReasonList reasons={item.topReasons} compact />
      </div>
      <div className={styles.rowSide}>
        {item.isOutsidePreferences ? (
          <Badge tone="amber">Outside your preferences</Badge>
        ) : (
          <Score score={item.score} />
        )}
        <div className={styles.rowActions}>
          {action}
          <MatchButtons roleId={item.roleId} title={item.title} state={item.state} />
        </div>
      </div>
    </li>
  );
}

/** The fit score: how much of what could be compared lines up, out of 100. */
export function Score({ score }: { score: number }) {
  return (
    <span className={styles.score} data-testid="match-score">
      <span className="visually-hidden">Fit score </span>
      <b className="num">{score}</b>
      <span> of 100</span>
    </span>
  );
}
