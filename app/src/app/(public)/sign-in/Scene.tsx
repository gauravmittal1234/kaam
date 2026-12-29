import { Avatar, CompanyMark, Icon } from '@/components/ui';
import { TypedCompany, TypedName } from './Typed';
import styles from './Scene.module.css';

/**
 * What happens on each side, in one picture: a job, the case study written for it, the answer.
 * The name and the company follow what is typed in the form. Examples, and they say so.
 */
export function CandidateScene({
  caption = 'An example. The people, the company and the figures are made up.',
}: {
  caption?: string;
}) {
  return (
    <figure className={styles.scene} data-for="candidate">
      <div className={styles.stage} aria-hidden="true">
        <div className={`${styles.card} ${styles.job}`}>
          <CompanyMark name="Example Pay" />
          <div>
            <b>Product Manager, Checkout</b>
            <span>Example Pay, Bengaluru</span>
            <em>
              <Icon name="check" size="sm" />
              Strong fit
            </em>
          </div>
        </div>
        <div className={styles.sheet}>
          <p className={styles.by}>
            Case study by{' '}
            <b>
              <TypedName or="Asha" />
            </b>
          </p>
          <p className={styles.title}>Why small shops lose buyers at the last step</p>
          <div className={styles.steps}>
            {[
              ['Cart', 100],
              ['Address', 82],
              ['Payment', 47],
            ].map(([name, left]) => (
              <span key={name} data-low={left === 47 || undefined}>
                <i />
                <small>{name}</small>
                <b>{left}</b>
              </span>
            ))}
          </div>
          <p className={styles.words}>
            I would start with payment on slow phones. I <mark>cut drop-off from 31% to 22%</mark>{' '}
            there before.
          </p>
          <span className={styles.source}>
            <Icon name="file" size="sm" />
            From the resume
          </span>
        </div>
        <div className={`${styles.card} ${styles.reply}`}>
          <Avatar name="Meera Iyer" />
          <div>
            <span>Meera, Head of Product</span>
            <b>
              <TypedName or="Asha" />, this is our exact problem. Can you talk on Thursday?
            </b>
          </div>
        </div>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const IDEAS = [
  { name: 'Dev Menon', idea: 'Tell the shop why a payment failed' },
  { name: 'Sana Pillai', idea: 'Keep the basket when the connection drops' },
];

export function HiringScene() {
  return (
    <figure className={styles.scene} data-for="hiring">
      <div className={styles.stage} aria-hidden="true">
        <div className={`${styles.card} ${styles.job}`}>
          <CompanyMark name="Example Pay" />
          <div>
            <b>Product Manager, Checkout</b>
            <span>
              <TypedCompany or="Example Pay" />, Bengaluru
            </span>
            <em>3 ideas in</em>
          </div>
        </div>
        <div className={styles.ideas}>
          <div className={styles.idea} data-first>
            <p>
              <Avatar name="Ishita Rao" />
              <span>
                <b>Ishita Rao</b>
                <small>Product Manager, 6 years</small>
              </span>
              <em>
                <Icon name="check" size="sm" />
                Shortlisted
              </em>
            </p>
            <strong>Let a new shop take its first payment before the paperwork is done</strong>
          </div>
          {IDEAS.map((one) => (
            <div key={one.name} className={styles.idea}>
              <p>
                <Avatar name={one.name} size="sm" />
                <b>{one.name}</b>
              </p>
              <strong>{one.idea}</strong>
            </div>
          ))}
        </div>
        <div className={`${styles.card} ${styles.reply}`}>
          <Avatar name="Ishita Rao" />
          <div>
            <span>Ishita, a minute ago</span>
            <b>Thursday at 4 works. I will bring the first sketch.</b>
          </div>
        </div>
      </div>
      <figcaption>An example. The people and the role are made up.</figcaption>
    </figure>
  );
}
