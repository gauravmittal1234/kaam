import Link from 'next/link';
import type { ReactNode } from 'react';
import { Fit, JobCard } from '@/components/job-card';
import { Badge, Icon } from '@/components/ui';
import { workNote } from '@/lib/engagement';
import { fewDetails, isOldPosting, postedShort, whereText } from '../format';
import type { MatchListItem } from '../types';
import { routeText, waitText, type PitchRoute } from '@/modules/pitch-routes/types';
import { NotForMeButton, SaveButton } from './MatchActions';
import { PickLink } from './PickLink';
import { ReasonList } from './Reasons';
import styles from './matches.module.css';

/** One open role in a list. `brief` is a row among a few: one reason at most, and no saving. */
export function MatchRow({
  item,
  now,
  action,
  flag,
  route,
  isNew = false,
  brief,
  pane,
  logo,
  isMissNamed,
}: {
  item: MatchListItem;
  now: Date;
  /** The next step for this role. */
  action?: ReactNode;
  /** Where the candidate's own pitch for it stands. */
  flag?: ReactNode;
  /** How a pitch for it can go out. Not said once there is a pitch; among a few, only a wait. */
  route?: PitchRoute | null;
  /** One of this morning's picks. */
  isNew?: boolean;
  brief?: boolean;
  /** In the list with a job open beside it: where a click goes, and whether this is the one. */
  pane?: { href: string; isPicked: boolean };
  logo?: string | null;
  /** The heading over it says what it misses: it is not said again to the eye. */
  isMissNamed?: boolean;
}) {
  const href = `/matches/${item.roleId}`;
  const isOld = isOldPosting(item.postedAt, now);
  const posted = postedShort(item.postedAt, now);
  // Among a few there is room for one, where the pay would be. What a job misses is always said.
  const reasons = !brief
    ? item.topReasons
    : item.isOutsidePreferences
      ? item.topReasons.filter((reason) => reason.kind === 'outside')
      : item.pay
        ? []
        : item.topReasons.slice(0, 1);
  const misses = isMissNamed ? reasons.filter((reason) => reason.kind === 'outside') : [];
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
      place={whereText(item.cities, item.remote, item.isInIndia)}
      // Full time is what people expect; anything else is said up front.
      kind={workNote(item)}
      detail={
        <>
          {isNew ? <b className={styles.fresh}>New today</b> : null}
          {isNew && posted && posted !== 'Today' ? <span>, posted {posted}</span> : null}
          {isNew
            ? null
            : item.savedFrom
              ? `Saved from ${item.savedFrom}`
              : item.isAddedByYou
                ? 'Added by you'
                : (posted ?? 'No date given')}
          {isOld ? <span>, may be filled</span> : null}
          {misses.map((reason) => (
            <span key={reason.text} className="visually-hidden">
              . Outside your preferences: {reason.text}
            </span>
          ))}
        </>
      }
      hasLongDetail={isOld || isNew}
      pay={item.pay}
      fit={
        item.isOutsidePreferences ? null : (
          <Fit
            score={item.score}
            isThin={fewDetails({ pay: item.pay, reasons: item.topReasons }) !== null}
          />
        )
      }
      reasons={reasons
        .filter((reason) => !misses.includes(reason))
        .map((reason) => (
          <ReasonList key={`${reason.dimension}:${reason.text}`} reasons={[reason]} isBrief />
        ))}
      wait={brief && route && waitText(route) ? <RouteNote route={route} /> : null}
      status={
        !item.isCompanyReviewed ? (
          <Badge tone="amber">Company not reviewed</Badge>
        ) : (
          (flag ?? (route && !brief ? <RouteNote route={route} /> : undefined))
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

const ROUTE_ICON = {
  rolish: 'check',
  person: 'user',
  inbox: 'send',
  none: 'search',
  closed: 'lock',
} as const;

/** How a pitch would go out, before anybody writes one: a few words, or the sentence given. */
export function RouteNote({ route, text }: { route: PitchRoute; text?: string }) {
  return (
    <p
      className={styles.route}
      data-route={route.kind}
      data-open={route.isOpen || undefined}
      data-testid="pitch-route"
    >
      <Icon name={ROUTE_ICON[route.kind]} size="sm" />
      <span>{text ?? routeText(route)}</span>
    </p>
  );
}
