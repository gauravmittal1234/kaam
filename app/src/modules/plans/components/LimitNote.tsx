import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';
import { writeDay } from '@/lib/india-time';
import type { Allowance, Owner } from '../allowance';
import { listMade } from '../made';
import { addsOf, choosePath, countOf, plansFor } from '../plans';
import { formatRupees, listOf } from '../words';
import { PassMark } from './PassLine';
import styles from './limit.module.css';

/**
 * The moment something is used up. First what they made and what still works, then what happens if
 * they do nothing, and only then what a pass gives and costs. It is news, not a wall.
 */
export async function LimitNote({
  allowance,
  owner,
  back,
  also,
  children,
}: {
  allowance: Allowance;
  owner: Owner;
  /** This page, to come back to after paying. */
  back?: string;
  /** One more sentence about what still works on this page. */
  also?: string;
  /** What else can be done from here, today. */
  children?: ReactNode;
}) {
  const { feature, free, passes, gifts, freeAgainOn, usedThisMonth } = allowance;
  const made = await listMade(owner, feature.key, { limit: 3 });
  const [pass] = plansFor(feature.audience);
  const day = writeDay(freeAgainOn).replace(/^\w+ /, '');
  const more = usedThisMonth - made.length;
  return (
    <section className={styles.limit} aria-labelledby="limit-title" data-testid="limit-note">
      <div className={styles.kept}>
        <h2 id="limit-title">
          You have used this month’s {free.limit === 1 ? feature.one : feature.many}
          {passes.length > 0 ? ' and your pass’s' : ''}
          {gifts.limit > 0 ? ` and the ${gifts.limit} you were given` : ''}
        </h2>
        {made.length > 0 ? (
          <ul aria-label="Made this month">
            {made.map(({ title, note, href }, index) => (
              <li key={index}>
                {href ? <Link href={href}>{title}</Link> : <b>{title}</b>}
                <span>{note}</span>
              </li>
            ))}
            {more > 0 ? (
              <li>
                <span>And {more} more this month</span>
              </li>
            ) : null}
          </ul>
        ) : null}
        <p>
          {feature.stays}
          {also ? ` ${also}` : ''}
        </p>
        {children ? <div className={styles.other}>{children}</div> : null}
      </div>
      <div className={styles.ways}>
        <div>
          <h3>If you do nothing</h3>
          <p>
            {countOf(feature, free.limit).replace(' ', ' more ')} on <b>{day}</b>, free.
          </p>
        </div>
        {pass ? (
          <div>
            <h3>
              <PassMark /> {pass.name}, {formatRupees(pass.pricePaise)} once
            </h3>
            <p>Adds {listOf(addsOf(feature.audience, pass.extras))}. It never renews.</p>
            <ButtonLink href={choosePath(feature.audience, back)} size="sm">
              See the plans
            </ButtonLink>
          </div>
        ) : null}
      </div>
    </section>
  );
}
