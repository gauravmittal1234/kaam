import Link from 'next/link';
import type { ReactNode } from 'react';
import { Fit, JobCard, JobFacts } from '@/components/job-card';
import { Badge } from '@/components/ui';
import { engagementText } from '@/lib/engagement';
import { isOldPosting, postedShort, whereText } from '../format';
import type { MatchListItem } from '../types';
import { NotForMeButton, SaveButton } from './MatchActions';
import { PickLink } from './PickLink';
import { ReasonList } from './Reasons';

/** One open role in a list. `brief` is a row among a few: no reasons, and no saving. */
export function MatchRow({
  item,
  now,
  action,
  flag,
  brief,
  pane,
  logo,
}: {
  item: MatchListItem;
  now: Date;
  /** The next step for this role. */
  action?: ReactNode;
  /** Where the candidate's own pitch for it stands. */
  flag?: ReactNode;
  brief?: boolean;
  /** In the list with a job open beside it: where a click goes, and whether this is the one. */
  pane?: { href: string; isPicked: boolean };
  logo?: string | null;
}) {
  const href = `/matches/${item.roleId}`;
  const isOld = isOldPosting(item.postedAt, now);
  return (
    <JobCard
      look={brief ? 'row' : 'card'}
      company={item.companyName}
      companyNote={item.unreviewedDomain ? `(${item.unreviewedDomain})` : null}
      logo={logo}
      data-testid="match-row"
      opensBeside={Boolean(pane)}
      isPicked={pane?.isPicked}
      title={
        pane ? (
          <PickLink href={href} paneHref={pane.href} isPicked={pane.isPicked}>
            {item.title}
          </PickLink>
        ) : (
          <Link href={href}>{item.title}</Link>
        )
      }
      detail={postedShort(item.postedAt, now)}
      flags={
        flag || isOld || !item.isCompanyReviewed ? (
          <>
            {flag}
            {item.isCompanyReviewed ? null : <Badge tone="amber">Company not reviewed</Badge>}
            {isOld ? <Badge>May be filled</Badge> : null}
          </>
        ) : null
      }
      facts={
        <JobFacts
          pay={item.pay}
          place={whereText(item.cities, item.remote)}
          // Full time is what people expect; anything else is said up front.
          kind={
            item.engagement && item.engagement !== 'full_time'
              ? engagementText(item.engagement, item.contractMonths)
              : null
          }
        />
      }
      fit={item.isOutsidePreferences ? null : <Fit score={item.score} />}
      reasons={
        brief || item.topReasons.length === 0 ? null : (
          <ReasonList reasons={item.topReasons} isBrief />
        )
      }
      actions={
        brief ? (
          action
        ) : (
          <>
            {action}
            <SaveButton roleId={item.roleId} title={item.title} state={item.state} iconOnly />
            {item.state === 'dismissed' ? null : (
              <NotForMeButton roleId={item.roleId} title={item.title} iconOnly />
            )}
          </>
        )
      }
    />
  );
}
