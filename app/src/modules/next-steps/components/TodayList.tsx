'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ButtonLink, CompanyMark, Icon, type IconName } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { MOVES_ON_PHONE, MOVES_SHOWN } from '../shown';
import styles from './today.module.css';

export interface Move {
  key: string;
  icon: IconName;
  title: string;
  /** The title is the job itself, which a phone keeps to one line. */
  isJob?: boolean;
  /** The role and the company, or why. Untrusted text: shown as text only. */
  about: ReactNode;
  /** Whose mark stands beside it. Null: it is about no company, and the icon stands there. */
  company: { name: string; logo: string | null } | null;
  /** A deadline or a time, or the figure it is about. */
  when: string | null;
  isUrgent: boolean;
  /** The one thing to do about it. */
  action: ReactNode;
  /** The action is answers to choose from, and not a way on: a row on a phone is no press then. */
  isAsked?: boolean;
}

/** The title names the company, so on a phone the day alone is enough under it. */
const isNamed = ({ title, company, when }: Move) =>
  when !== null && company !== null && shownName(title).includes(shownName(company.name));

/**
 * What waits for the person, most pressing first, one line and one button each. Nothing is
 * marked as done here: a row goes away once it is really done.
 */
export function TodayList({
  moves,
  waiting,
}: {
  moves: Move[];
  /** How many applications wait: the number on their badge, and under "Needs you" there. */
  waiting: number;
}) {
  const [isWhole, setWhole] = useState(false);
  const more = moves.length - MOVES_SHOWN;
  // A number only where it is the one the page it opens shows, or where it is these rows.
  const isCounted = waiting > 0 && (more > 0 || moves.length === waiting);
  const all = isCounted ? `See all ${waiting.toLocaleString('en-IN')}` : 'See all';
  const isFolded = moves.length > MOVES_ON_PHONE && !isWhole;
  return (
    <section
      className={styles.today}
      data-edge
      data-testid="next-steps"
      aria-labelledby="next-title"
    >
      <header>
        <h2 id="next-title">Next for you</h2>
        {more > 0 ? (
          <ButtonLink href="/tracker" size="sm" variant="tonal">
            {more.toLocaleString('en-IN')} more
          </ButtonLink>
        ) : null}
      </header>
      <ol>
        {moves.slice(0, MOVES_SHOWN).map((move, place) => (
          <li
            key={move.key}
            data-key={move.key}
            data-urgent={move.isUrgent || undefined}
            data-asked={move.isAsked || undefined}
            data-job={move.isJob || undefined}
            data-folded={(isFolded && place >= MOVES_ON_PHONE) || undefined}
          >
            {move.company ? (
              <CompanyMark name={move.company.name} logo={move.company.logo} />
            ) : (
              <span className={styles.icon}>
                <Icon name={move.icon} />
              </span>
            )}
            <div className={styles.line}>
              <div className={styles.words}>
                <h3>{shownName(move.title)}</h3>
                <p data-said={isNamed(move) || undefined}>
                  <span>{move.about}</span>
                  {move.when ? <b>{move.when}</b> : null}
                </p>
              </div>
              <div className={styles.action}>{move.action}</div>
            </div>
          </li>
        ))}
      </ol>
      {/* A phone alone. More than fit here are on their own page; else the rest opens in place. */}
      {!isFolded ? null : more > 0 ? (
        <Link href="/tracker" className={styles.all}>
          {all}
        </Link>
      ) : (
        <button type="button" className={styles.all} onClick={() => setWhole(true)}>
          {all}
        </button>
      )}
    </section>
  );
}
