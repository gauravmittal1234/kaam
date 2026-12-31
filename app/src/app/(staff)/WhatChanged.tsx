import styles from './staff.module.css';

interface Identity {
  name: string;
  website: string | null;
}

/** For a company its own team changed after it was approved: what it was, and what it is now. */
export function WhatChanged({
  was,
  now,
  emailDomain,
}: {
  was: Identity;
  now: Identity;
  emailDomain: string | null;
}) {
  return (
    <span data-testid="what-changed">
      <strong>Second review</strong>
      <small>
        Name: was {was.name}, now {now.name}
      </small>
      <small>
        Website: was {was.website ?? 'none'}, now {now.website ?? 'none'}
      </small>
      {now.website && now.website !== emailDomain ? (
        <small className={styles.flagged}>
          {now.website} is not their checked email domain{emailDomain ? `, ${emailDomain}` : ''}
        </small>
      ) : null}
    </span>
  );
}
