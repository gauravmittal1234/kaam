import type { ReactNode } from 'react';
import { Fit, JobCard } from '@/components/job-card';
import { Avatar, Badge, Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { MatchList } from '@/modules/matching';
import { ReasonList } from '@/modules/matching/components';
import { fewDetails } from '@/modules/matching/format';
import styles from './pictures.module.css';

/** What each step of the path leads to, drawn. Made-up things say that they are an example. */

/** Before there are jobs: where they will land. */
export function ExampleJobs() {
  return (
    <div className={styles.jobs}>
      <p className={`${styles.caption} ${phone.wide}`}>
        Jobs that fit land here, each with the reasons why.
      </p>
      <Badge>An example</Badge>
      <JobCard
        as="div"
        level={null}
        company="A company you would like"
        title="Senior Product Manager"
        place="Bengaluru"
        detail="2d ago"
        pay={{ min: 4_500_000, max: 6_000_000, interval: 'year' }}
        fit={<Fit score={92} />}
        reasons={[
          <ReasonList
            key="skills"
            isBrief
            reasons={[{ kind: 'fit', dimension: 'skills', text: '5 of your skills' }]}
          />,
        ]}
      />
    </div>
  );
}

/** One job, and the three things that are written for it. */
export function PitchPicture({
  match,
  logo,
}: {
  match: MatchList['items'][number];
  logo?: string | null;
}) {
  return (
    <div className={styles.pitch}>
      <JobCard
        as="div"
        level={null}
        look="inset"
        company={match.companyName}
        logo={logo}
        title={match.title}
        place={match.cities.join(', ') || null}
        pay={match.pay}
        fit={
          <Fit
            score={match.score}
            isThin={fewDetails({ pay: match.pay, reasons: match.topReasons }) !== null}
          />
        }
      />
      <ul className={styles.papers} aria-label="What we draft for it">
        <Paper icon="send" name="Email">
          To the people hiring
        </Paper>
        <Paper icon="idea" name="Case study">
          One idea, worked out
        </Paper>
        <Paper icon="file" name="Resume">
          Ordered for this job
        </Paper>
      </ul>
    </div>
  );
}

function Paper({
  icon,
  name,
  children,
}: {
  icon: 'send' | 'idea' | 'file';
  name: string;
  children: string;
}) {
  return (
    <li>
      <Icon name={icon} />
      <b>{name}</b>
      <small>{children}</small>
    </li>
  );
}

/** The email on its way: from them, to the company, and who presses Send. */
export function SendPicture({
  from,
  to,
  isApproved,
}: {
  from: string;
  to: string;
  isApproved: boolean;
}) {
  return (
    <div className={styles.letter}>
      <dl>
        <div>
          <dt>From</dt>
          <dd>{from}</dd>
        </div>
        <div>
          <dt>To</dt>
          <dd>{to}</dd>
        </div>
      </dl>
      <span className={styles.lines} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <ol>
        <li data-done>
          <Icon name="check" size="sm" />
          We draft
        </li>
        <li data-done={isApproved || undefined}>
          {isApproved ? <Icon name="check" size="sm" /> : null}
          You approve
        </li>
        <li>
          <Icon name="send" size="sm" />
          You send
        </li>
      </ol>
    </div>
  );
}

/** Their own name on three looks. */
export function LooksPicture({ name, headline }: { name: string; headline: string | null }) {
  return (
    <div className={styles.looks} aria-hidden="true">
      {(['modern', 'classic', 'compact'] as const).map((look) => (
        <div key={look} data-look={look}>
          <b>{name}</b>
          {headline ? <small>{headline}</small> : null}
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}

/** The first line of a role, with its gaps. */
export function WantedPicture() {
  return (
    <p className={styles.wanted}>
      We need a <span>role</span>, working from <span>place</span>, with <span>years</span> behind
      them.
    </p>
  );
}

/** What arrives with every applicant. */
export function ApplicantPicture() {
  return (
    <div className={styles.applicant}>
      <p className={styles.caption}>What each applicant sends you</p>
      <div>
        <span className={styles.idea}>
          <Icon name="idea" />
        </span>
        <strong>One idea for your team, worked out</strong>
        <span className={styles.lines} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <ul>
          <li>Case study</li>
          <li>Pitch</li>
          <li>Resume</li>
        </ul>
      </div>
    </div>
  );
}

/** Them, and the places beside them. */
export function TeamPicture({ name }: { name: string }) {
  const seats: ReactNode[] = [0, 1].map((seat) => (
    <span key={seat} className={styles.seat}>
      <Icon name="plus" />
    </span>
  ));
  return (
    <div className={styles.team} aria-hidden="true">
      {seats[0]}
      <span className={styles.you}>
        <Avatar name={name} size="xl" />
        You
      </span>
      {seats[1]}
    </div>
  );
}
