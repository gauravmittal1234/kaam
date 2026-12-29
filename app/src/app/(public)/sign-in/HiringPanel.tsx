import { Avatar } from '@/components/ui';
import styles from './HiringPanel.module.css';

const PEOPLE = [
  {
    name: 'Ishita Rao',
    now: 'Product Manager, 6 years',
    idea: 'Let a new shop take its first payment before it finishes the paperwork',
  },
  {
    name: 'Dev Menon',
    now: 'Product Manager, 5 years',
    idea: 'Show every shop why a payment failed, in its own language',
  },
];

/** What a hiring team gets, beside the sign-in form when Hiring is chosen. An example, and says so. */
export function HiringPanel() {
  return (
    <>
      <div className={styles.say}>
        <p className={styles.line}>Read the idea before the resume.</p>
        <p className={styles.under}>
          Post a role. Each candidate answers with a case study: one problem of yours, and how they
          would solve it. You know whom to call.
        </p>
      </div>
      <figure className={styles.scene}>
        <div className={styles.list} aria-hidden="true">
          <p className={styles.role}>
            Senior Product Manager, Checkout
            <span>2 new</span>
          </p>
          {PEOPLE.map((person) => (
            <div key={person.name} className={styles.person}>
              <Avatar name={person.name} />
              <div>
                <b>{person.name}</b>
                <small>{person.now}</small>
                <p>{person.idea}</p>
              </div>
            </div>
          ))}
        </div>
        <figcaption>An example. The people and the role are made up.</figcaption>
      </figure>
    </>
  );
}
