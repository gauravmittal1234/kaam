import { Icon } from '@/components/ui';
import styles from './LivePitch.module.css';

/** A pitch being written, with the facts it takes from a profile marked. An example, and says so. */
export function LivePitch() {
  return (
    <figure className={styles.scene}>
      <div className={styles.letter} aria-hidden="true">
        <p className={styles.to}>
          <span>To</span> Head of Product, Example Pay
        </p>
        <p className={styles.subject}>Fewer lost checkouts at Example Pay</p>
        <p className={styles.words}>
          <span>Your team is hiring to fix checkout for small shops.</span>{' '}
          <span>
            I <mark>cut checkout drop-off from 31% to 22%</mark> in two quarters,
          </span>{' '}
          <span>
            with <mark>a team of six</mark>.
          </span>{' '}
          <span>I would start with the payment step on slow phones.</span>{' '}
          <span>Could we talk this week?</span>
        </p>
        <p className={styles.state}>
          <span data-when="written">
            <Icon name="lock" size="sm" />
            Waits for your yes
          </span>
          <span data-when="sent">
            <Icon name="check" size="sm" />
            You approve, it goes
          </span>
        </p>
      </div>
      <div className={styles.fact} aria-hidden="true">
        <Icon name="file" size="sm" />
        From the resume
      </div>
      <figcaption>An example. The person and the company are made up.</figcaption>
    </figure>
  );
}
