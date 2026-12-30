'use client';

import { useState } from 'react';
import { removePayoutDetailsAction, savePayoutDetailsAction } from '@/app/actions/insiders';
import { Button, Dialog, Field, Icon } from '@/components/ui';
import { DETAILS_WAIT_HOURS } from '../constants';
import styles from './earnings.module.css';
import { useRun } from './use-run';

export interface ShownDetails {
  kind: 'upi' | 'bank';
  shown: string;
  /** While they are new: when they are used from. */
  from: string | null;
}

/** Where the money goes: the last characters, and a way to change or remove them. */
export function PayoutDetails({ details }: { details: ShownDetails | null }) {
  const [isOpen, setOpen] = useState(false);
  const removal = useRun();
  return (
    <div className={styles.where}>
      <h2>Where it goes</h2>
      <div className={styles.to}>
        <Icon name={details ? 'check' : 'lock'} />
        <p>
          <b data-testid="payout-to">{details ? details.shown : 'Not set yet'}</b>
          <span>
            {!details
              ? 'A UPI ID or a bank account in India'
              : details.from
                ? `New. Used from ${details.from}`
                : details.kind === 'upi'
                  ? 'UPI ID'
                  : 'Bank account'}
          </span>
        </p>
      </div>
      {removal.error ? (
        <p className={styles.wrong} role="alert">
          {removal.error}
        </p>
      ) : null}
      <div>
        <Button
          variant={details ? 'outline' : 'primary'}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {details ? 'Change' : 'Add where to send it'}
        </Button>
        {details ? (
          <Button
            variant="ghost"
            busy={removal.pending}
            onClick={() => removal.run(removePayoutDetailsAction)}
          >
            Remove
          </Button>
        ) : null}
      </div>
      {isOpen ? <DetailsDialog onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

const FORM = 'payout-details';

function DetailsDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<'upi' | 'bank'>('upi');
  const { pending, error, run } = useRun();
  return (
    <Dialog
      isOpen
      onClose={onClose}
      isLocked={pending}
      title="Where should we send it?"
      actions={
        <Button type="submit" form={FORM} variant="primary" busy={pending}>
          Save
        </Button>
      }
    >
      <form
        id={FORM}
        className={styles.form}
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          run(() => savePayoutDetailsAction(values), onClose);
        }}
      >
        <fieldset className={styles.kinds}>
          <legend className="visually-hidden">Kind</legend>
          {(
            [
              ['upi', 'UPI ID'],
              ['bank', 'Bank account'],
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <Field label="Name on the account" name="name" required maxLength={100} />
        {kind === 'upi' ? (
          <Field
            key="upi"
            label="UPI ID"
            name="address"
            required
            maxLength={320}
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            hint="Like name@bank"
          />
        ) : (
          <>
            <Field
              key="account"
              label="Account number"
              name="account"
              required
              inputMode="numeric"
              maxLength={24}
            />
            <Field
              label="Account number again"
              name="accountAgain"
              required
              inputMode="numeric"
              maxLength={24}
            />
            <Field
              label="IFSC"
              name="ifsc"
              required
              maxLength={11}
              autoCapitalize="characters"
              spellCheck={false}
              hint="11 characters, on your cheque or in your bank’s app"
            />
          </>
        )}
        {error ? (
          <p className={styles.wrong} role="alert">
            {error}
          </p>
        ) : null}
        <p>
          It is kept locked, and only its last characters are ever shown. New details are used after{' '}
          {DETAILS_WAIT_HOURS} hours, and we email you about the change.
        </p>
      </form>
    </Dialog>
  );
}

export function PrintStatement() {
  return <Button onClick={() => window.print()}>Print or save</Button>;
}
