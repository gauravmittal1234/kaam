'use client';

import { useState } from 'react';
import { shownName } from '@/lib/shown-name';
import {
  CITY_LIMIT,
  noticeText,
  sharedText,
  sharedTextInFull,
  type SharedFacts,
} from '@/lib/shared-facts';
import styles from './share-facts.module.css';

/** Where the ticks and the values start: the ticks from the last time, the values from their profile. */
export interface ShareStart {
  isNoticeOn: boolean;
  noticeDays: number | null;
  isCityOn: boolean;
  city: string;
  isMoveOn: boolean;
}

const NOTICE_DAYS = [0, 15, 30, 45, 60, 90];

export function useShareFacts(start: ShareStart) {
  const [value, setValue] = useState(start);
  const city = value.city.replace(/\s+/g, ' ').trim();
  const facts: SharedFacts = {
    noticeDays: value.isNoticeOn ? value.noticeDays : null,
    city: value.isCityOn ? city || null : null,
    isOpenToMove: value.isMoveOn,
  };
  /** A tick with nothing beside it would be read as shared, and nothing would go. */
  const problem =
    value.isNoticeOn && value.noticeDays === null
      ? 'Choose your notice period, or take its tick away.'
      : value.isCityOn && !city
        ? 'Name your city, or take its tick away.'
        : null;
  return { value, setValue, facts, problem };
}

/**
 * "Also share": the few facts a hiring team asks for first. Nothing goes without its own tick,
 * and under the ticks stands exactly what they will read.
 */
export function ShareFacts({
  share: { value, setValue, facts },
  companyName,
}: {
  share: ReturnType<typeof useShareFacts>;
  companyName: string;
}) {
  const set = (change: Partial<ShareStart>) => setValue({ ...value, ...change });
  const days =
    value.noticeDays === null || NOTICE_DAYS.includes(value.noticeDays)
      ? NOTICE_DAYS
      : [...NOTICE_DAYS, value.noticeDays].sort((a, b) => a - b);
  const isAny = sharedText(facts).length > 0;
  return (
    <fieldset className={styles.share} data-testid="share-facts">
      <legend>
        Also share <span>Your choice. Hiring teams often ask this first.</span>
      </legend>
      <div className={styles.row}>
        <label>
          <input
            type="checkbox"
            checked={value.isNoticeOn}
            onChange={(event) => set({ isNoticeOn: event.target.checked })}
          />
          Notice period
        </label>
        <select
          aria-label="Your notice period"
          disabled={!value.isNoticeOn}
          value={value.noticeDays ?? ''}
          onChange={(event) =>
            set({ noticeDays: event.target.value === '' ? null : Number(event.target.value) })
          }
        >
          <option value="">Choose</option>
          {days.map((each) => (
            <option key={each} value={each}>
              {each === 0 ? noticeText(0) : `${each} days`}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.row}>
        <label>
          <input
            type="checkbox"
            checked={value.isCityOn}
            onChange={(event) => set({ isCityOn: event.target.checked })}
          />
          City you live in
        </label>
        <input
          type="text"
          aria-label="Your city"
          disabled={!value.isCityOn}
          maxLength={CITY_LIMIT}
          autoComplete="address-level2"
          value={value.city}
          onChange={(event) => set({ city: event.target.value })}
        />
      </div>
      <div className={styles.row}>
        <label>
          <input
            type="checkbox"
            checked={value.isMoveOn}
            onChange={(event) => set({ isMoveOn: event.target.checked })}
          />
          I am open to moving for work
        </label>
      </div>
      <p className={styles.shown} aria-live="polite" data-testid="share-shown">
        {isAny
          ? `${shownName(companyName)} will read:`
          : `Nothing ticked. ${shownName(companyName)} will read:`}{' '}
        <b>{sharedTextInFull(facts).join(' · ')}</b>
      </p>
    </fieldset>
  );
}
