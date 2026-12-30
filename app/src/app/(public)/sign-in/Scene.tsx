import { Avatar, CompanyMark, Icon } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { OpenJobs } from './open-jobs';
import { TypedCompany, TypedName } from './Typed';
import styles from './Scene.module.css';

/**
 * What happens on each side, in one picture: a job, the case study written for it, the answer.
 * The job is a real open one. What stands around it is an example, says so, and claims nothing
 * about the company: no figure of theirs, no name, no reply in their name.
 */
export function CandidateScene({ job }: { job: OpenJobs['one'] }) {
  return (
    <figure className={styles.scene} data-for="candidate">
      <div className={styles.stage} aria-hidden="true">
        <div className={`${styles.card} ${styles.job}`}>
          <CompanyMark name={job?.company ?? 'Product'} logo={job?.logo} />
          <div>
            <b>{job?.title ?? 'Product Manager'}</b>
            <span>{job ? `${shownName(job.company)}, ${job.city}` : 'Bengaluru'}</span>
            <em>
              <Icon name="check" size="sm" />
              Open now
            </em>
          </div>
        </div>
        <div className={styles.sheet}>
          <p className={styles.by}>
            <span>
              Case study by{' '}
              <b>
                <TypedName or="Asha" />
              </b>
            </span>
            <i>Example</i>
          </p>
          <p className={styles.title}>What I would do in my first 90 days</p>
          <div className={styles.steps}>
            {PLAN.map(([what, day]) => (
              <span key={what}>
                <i />
                <small>{what}</small>
                <b>{day}</b>
              </span>
            ))}
          </div>
          <p className={styles.words}>
            I would start where people give up. I <mark>cut drop-off from 31% to 22%</mark> in my
            last job.
          </p>
          <span className={styles.source}>
            <Icon name="file" size="sm" />
            From the resume
          </span>
        </div>
        <div className={`${styles.card} ${styles.reply}`}>
          <Avatar name="Hiring Manager" />
          <div>
            <span>A hiring manager</span>
            <b>
              <TypedName or="Asha" />, I like where you would start. Can you talk on Thursday?
            </b>
          </div>
        </div>
      </div>
    </figure>
  );
}

const PLAN = [
  ['Listen', 'Day 30'],
  ['Fix', 'Day 60'],
  ['Measure', 'Day 90'],
] as const;

const IDEAS = [
  { name: 'Dev Menon', idea: 'Tell the shop why a payment failed' },
  { name: 'Sana Pillai', idea: 'Keep the basket when the connection drops' },
];

export function HiringScene() {
  return (
    <figure className={styles.scene} data-for="hiring">
      <div className={styles.stage} aria-hidden="true">
        <div className={`${styles.card} ${styles.job}`}>
          <CompanyMark name="Product" />
          <div>
            <b>Product Manager</b>
            <span>
              <TypedCompany or="Your company" />, Bengaluru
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
                <small>Example, 6 years</small>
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
    </figure>
  );
}
