'use client';

import { useState } from 'react';
import { Field } from '@/components/ui';
import { formatRupees, moneyInWords, parseRupees, shortRupees } from '@/lib/rupees';
import styles from './pay-bar.module.css';

/** What the role's own posting says it pays, in whole rupees a year. */
export interface PostedPay {
  low: number | null;
  high: number | null;
}

/** Even steps a thumb can land on, with room on both sides of what is known. */
export function payScale(posted: PostedPay | null, current: number | null) {
  const known = [posted?.low, posted?.high, current].filter(
    (each): each is number => typeof each === 'number' && each > 0,
  );
  if (known.length === 0) return { from: 0, to: 10_000_000, step: 50_000 };
  const step = Math.max(...known) >= 1_000_000 ? 50_000 : 5_000;
  return {
    from: Math.floor((Math.min(...known) * 0.7) / (step * 10)) * step * 10,
    to: Math.ceil((Math.max(...known) * 1.3) / (step * 10)) * step * 10,
    step,
  };
}

/** The fixed pay as a bar to slide and a figure to type. Each follows the other. */
export function PayBar({
  posted,
  defaultValue,
}: {
  posted: PostedPay | null;
  defaultValue: number | null;
}) {
  const [typed, setTyped] = useState(defaultValue ? formatRupees(defaultValue).slice(1) : '');
  const { from, to, step } = payScale(posted, defaultValue);
  const parsed = parseRupees(typed);
  const amount = parsed === null || Number.isNaN(parsed) ? null : parsed;
  const at = (figure: number) =>
    Math.round(Math.min(1, Math.max(0, (figure - from) / (to - from))) * 10_000) / 100;
  const isPosted = posted !== null && (posted.low !== null || posted.high !== null);
  const start = at(posted?.low ?? from);
  const isOver = amount !== null && posted?.high != null && amount > posted.high;
  const isUnder = amount !== null && posted?.low != null && amount < posted.low;
  return (
    <div className={styles.pay}>
      <p className={styles.now} aria-live="polite">
        {amount ? <b>{shortRupees(amount)}</b> : <span>Slide to what you will pay</span>}
        {isOver || isUnder ? (
          <span>{isOver ? 'More than you posted' : 'Less than you posted'}</span>
        ) : null}
      </p>
      <div className={styles.slider}>
        {/* Drawn with attributes: the security policy allows no inline style. */}
        <svg aria-hidden="true" width="100%" height="36">
          <rect width="100%" height="36" rx="8" className={styles.track} />
          {amount ? <rect width={`${at(amount)}%`} height="36" className={styles.set} /> : null}
        </svg>
        <input
          type="range"
          aria-label="Slide to the fixed pay"
          aria-valuetext={amount ? `${shortRupees(amount)} a year` : 'Not set yet'}
          min={from}
          max={to}
          step={step}
          value={Math.min(to, Math.max(from, amount ?? from))}
          onChange={(event) => setTyped(formatRupees(Number(event.target.value)).slice(1))}
        />
      </div>
      {isPosted ? (
        <div className={styles.mark}>
          <svg aria-hidden="true" width="100%" height="6">
            <rect width="100%" height="6" rx="3" className={styles.track} />
            <rect
              x={`${start}%`}
              width={`${Math.max(1.5, at(posted.high ?? to) - start)}%`}
              height="6"
              rx="3"
              className={styles.range}
            />
          </svg>
          <span>You posted</span>
          <b>{moneyInWords({ min: posted.low, max: posted.high })}</b>
        </div>
      ) : null}
      <Field
        label="Fixed pay for a year (₹)"
        name="fixedYearly"
        inputMode="numeric"
        autoComplete="off"
        maxLength={16}
        required
        value={typed}
        hint={
          Number.isNaN(parsed) ? 'Enter whole rupees, digits only' : 'Or type it, such as 25,00,000'
        }
        onChange={(event) => setTyped(event.target.value)}
      />
    </div>
  );
}
