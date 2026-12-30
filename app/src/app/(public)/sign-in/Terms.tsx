import { getConfig } from '@/lib/config';
import styles from './SignIn.module.css';

/** What signing in agrees to, on the public website. Nothing where there is no website. */
export function Terms() {
  const site = getConfig().waitlist.siteOrigin;
  if (!site) return null;
  return (
    <p className={styles.terms}>
      By continuing you accept the{' '}
      <a href={`${site}/terms.html`} target="_blank" rel="noopener noreferrer">
        Terms
      </a>{' '}
      and{' '}
      <a href={`${site}/privacy.html`} target="_blank" rel="noopener noreferrer">
        Privacy policy
      </a>
      .
    </p>
  );
}
