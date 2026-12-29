import type { ReactNode } from 'react';
import { ButtonLink, Card, Icon, PageHeader, Stack } from '@/components/ui';
import { ShowPathAgain, ShowTipsAgain } from './GuideControls';
import styles from './how.module.css';

interface Part {
  title: string;
  text: string;
  picture: ReactNode;
}

const Lines = () => (
  <span className={styles.lines} aria-hidden="true">
    <i />
    <i />
  </span>
);
const Row = ({
  icon,
  children,
  note,
}: {
  icon: 'check' | 'clock';
  children: string;
  note?: string;
}) => (
  <p className={styles.row} data-icon={icon}>
    <Icon name={icon} size="sm" />
    {children}
    {note ? <span>{note}</span> : null}
  </p>
);

const FOR_CANDIDATES: Part[] = [
  {
    title: 'Jobs that fit find you',
    text: 'We compare open jobs with your profile and preferences, and say why each one fits.',
    picture: (
      <div className={styles.sheet}>
        <strong>A job you would like</strong>
        <Row icon="check">Your skills</Row>
        <Row icon="check">Your city</Row>
        <Row icon="check">Your pay</Row>
      </div>
    ),
  },
  {
    title: 'We draft, you decide',
    text: 'Each pitch is an email, a case study and a resume for that one job. Change any word.',
    picture: (
      <div className={styles.papers}>
        {(
          [
            ['send', 'Email'],
            ['idea', 'Case study'],
            ['file', 'Resume'],
          ] as const
        ).map(([icon, name]) => (
          <div key={name} className={styles.sheet}>
            <Icon name={icon} />
            {name}
            <Lines />
          </div>
        ))}
      </div>
    ),
  },
  {
    title: 'You send, and follow it here',
    text: 'It goes when you press Send. Applications shows who answered and what to do next.',
    picture: (
      <ol className={styles.track}>
        <li data-done>Sent</li>
        <li data-done>Heard back</li>
        <li>Interview</li>
        <li>Offer</li>
      </ol>
    ),
  },
];

const FOR_HIRING: Part[] = [
  {
    title: 'Say who you need',
    text: 'Post a role in a few lines. Candidates it fits see it in their jobs.',
    picture: (
      <p className={styles.wanted}>
        We need a <span>role</span> in <span>place</span>
      </p>
    ),
  },
  {
    title: 'People bring an idea',
    text: 'Each applicant sends one idea for your team, worked out, with a pitch and a resume.',
    picture: (
      <div className={styles.sheet}>
        <Icon name="idea" />
        <strong>One idea for your team</strong>
        <Lines />
      </div>
    ),
  },
  {
    title: 'Answer in one place',
    text: 'Shortlist, write, offer times or decline. You see what they are told before it goes.',
    picture: (
      <ol className={styles.track}>
        <li data-done>New</li>
        <li data-done>Shortlisted</li>
        <li>Interview</li>
        <li>Offer</li>
      </ol>
    ),
  },
];

/** What happens, in three pictures. Also under the first step, when Home has nothing else yet. */
export function InThree({ who }: { who: 'candidate' | 'hiring' }) {
  return (
    <ol className={styles.parts}>
      {(who === 'candidate' ? FOR_CANDIDATES : FOR_HIRING).map((part, index) => (
        <li key={part.title}>
          <div className={styles.picture} aria-hidden="true">
            {part.picture}
          </div>
          <div className={styles.words}>
            <span aria-hidden="true">{index + 1}</span>
            <h2>{part.title}</h2>
            <p>{part.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Rolish in three pictures, to come back to, and the way to see the tips again. */
export function HowItWorks({
  who,
  isPathHidden,
  children,
}: {
  who: 'candidate' | 'hiring';
  isPathHidden: boolean;
  /** The whole story, where a page has more to tell than the three pictures. */
  children?: ReactNode;
}) {
  const isCandidate = who === 'candidate';
  return (
    <Stack>
      <PageHeader
        title="How Rolish works"
        actions={
          <ButtonLink href={isCandidate ? '/matches' : '/hiring/roles'} variant="primary">
            {isCandidate ? 'See your jobs' : 'See your roles'}
          </ButtonLink>
        }
      />
      {children ?? <InThree who={who} />}
      <Card>
        <div className={styles.again}>
          <Icon name="idea" />
          <div>
            <h2>Want a hand as you go?</h2>
            <p>Tips show one at a time, beside the button they are about.</p>
          </div>
          <div className={styles.buttons}>
            {isPathHidden ? <ShowPathAgain home={isCandidate ? '/home' : '/hiring'} /> : null}
            <ShowTipsAgain />
          </div>
        </div>
      </Card>
    </Stack>
  );
}
