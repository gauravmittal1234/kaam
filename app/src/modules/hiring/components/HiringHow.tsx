import type { ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/ui';
import type { Scorecard } from '../scorecards';
import { ToldPicker } from './ToldPicker';
import { SampleApplicants } from './samples';
import { ScoreLine } from './Scores';
import styles from './how.module.css';

const card = (authorName: string, ...scores: number[]): Scorecard => ({
  authorName,
  isYou: false,
  submittedAt: null,
  scores: scores.map((score, index) => ({ criterionId: index + 1, score, evidence: '' })),
});
const CARDS = [
  card('Priya Sample', 4, 3),
  card('Sam Example', 4, 2),
  card('Noor Placeholder', 3, 4),
];

const STEPS: {
  title: string;
  text: string;
  way: { href: string; label: string };
  picture: ReactNode;
}[] = [
  {
    title: 'Say who you need, and ask what matters',
    text: 'Post a role with its pay and the skills it takes. Add up to five questions. Candidates answer them as they apply, and no answer turns anybody away by itself.',
    way: { href: '/hiring/roles/new', label: 'Post a role' },
    picture: (
      <div className={styles.paper}>
        <b>Product Designer</b>
        <p>Pune, hybrid · ₹24 to 32 lakh a year</p>
        <ol className={styles.asks}>
          <li>
            How soon could you join?
            <span>Choice</span>
          </li>
          <li>
            Have you designed for people new to phones?
            <span>Yes or no</span>
          </li>
          <li>
            What would you change first in our app?
            <span>Short text</span>
          </li>
        </ol>
      </div>
    ),
  },
  {
    title: 'Each person brings an idea',
    text: 'A resume says what somebody did. Here they also send one idea for your team, worked out on a page. You read that first.',
    way: { href: '/hiring/sample', label: 'Read a sample application' },
    picture: <SampleApplicants />,
  },
  {
    title: 'Or go and find them',
    text: 'Search people who chose to be found, against a role you posted. You see their work and skills, not who they are. Write a short note; a yes opens the names and the talk.',
    way: { href: '/hiring/people', label: 'Find people' },
    picture: (
      <div className={styles.paper}>
        <div className={styles.hiddenPerson}>
          <Icon name="user" />
          <div>
            <b>Senior Product Designer</b>
            <p>7 years of work · Mumbai</p>
          </div>
          <Icon name="lock" size="sm" />
        </div>
        <ul className={styles.has}>
          {['Research', 'Prototyping', 'Design systems'].map((skill) => (
            <li key={skill}>
              <Icon name="check" size="sm" />
              {skill}
            </li>
          ))}
        </ul>
      </div>
    ),
  },
  {
    title: 'Score alone, then talk about the difference',
    text: 'Agree on three to six things to look for. Each of you scores on your own, with what you saw. Only then do you see each other’s, and where you do not agree is where to talk.',
    way: { href: '/hiring/roles', label: 'Choose a role to set this up' },
    picture: (
      <div className={styles.paper}>
        {['Finds the real problem', 'Works well with engineers'].map((name, index) => (
          <div key={name} className={styles.score}>
            <b>{name}</b>
            <ScoreLine criterion={{ id: index + 1, name, hint: null }} cards={CARDS} />
          </div>
        ))}
      </div>
    ),
  },
  {
    title: 'Answer everybody',
    text: 'Move somebody on or say no, and they are told in Rolish. You read the exact words before you press. Try it.',
    way: { href: '/hiring/applicants', label: 'See your applicants' },
    picture: <ToldPicker />,
  },
];

const NEVER = [
  'No computer scores or ranks a person for you.',
  'Nobody is turned away by a rule. A person on your team decides.',
  'You never see what a candidate earns or hopes to earn.',
  'Questions about age, caste, religion, marriage or health cannot be asked.',
];

/** How hiring here goes, from the role to the answer, each step with a made-up piece of it. */
export function HiringHow() {
  return (
    <div className={styles.how}>
      <ol className={styles.steps}>
        {STEPS.map(({ title, text, way, picture }, index) => (
          <li key={title}>
            <div className={styles.words}>
              <span aria-hidden="true">{index + 1}</span>
              <h2>{title}</h2>
              <p>{text}</p>
              <Link href={way.href}>
                {way.label}
                <Icon name="next" size="sm" />
              </Link>
            </div>
            <div className={styles.picture} data-step={index + 1}>
              {picture}
            </div>
          </li>
        ))}
      </ol>
      <section className={styles.never}>
        <h2>What Rolish does not do</h2>
        <ul>
          {NEVER.map((line) => (
            <li key={line}>
              <Icon name="x" size="sm" />
              {line}
            </li>
          ))}
        </ul>
      </section>
      <p className={styles.sample}>People, roles and figures in these pictures are made up.</p>
    </div>
  );
}
