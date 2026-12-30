import Link from 'next/link';
import type { ReactNode } from 'react';
import { ButtonLink, Icon, PageHeader, Stack, SheetRows } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { ShowPathAgain, ShowTipsAgain } from './GuideControls';
import { tourHref } from '../tour/stops';
import styles from './how.module.css';
import { TryCandidate } from './TryCandidate';
import { TryHiring } from './TryHiring';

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

/** What happens, in three pictures: under the first step, when Home has nothing else yet. */
export function InThree() {
  return (
    <ol className={styles.parts}>
      {FOR_CANDIDATES.map((part, index) => (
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

interface Question {
  ask: string;
  answer: string;
}

const ASKED: Record<'candidate' | 'hiring', Question[]> = {
  candidate: [
    {
      ask: 'Can Rolish send something without me?',
      answer:
        'No. A pitch goes when you press Send, and a follow-up when you say yes to it. An AI you connect can prepare things, and never sends.',
    },
    {
      ask: 'Who can see my profile and my pay?',
      answer:
        'A company reads what you send it. If you publish a web resume, people with its link read that too. Your pay is never shown to a company.',
    },
    {
      ask: 'Where do the jobs come from?',
      answer:
        'From the companies’ own job boards, and from teams that hire on Rolish. You can also add a job you found, by its link.',
    },
    {
      ask: 'Can I leave, and take my things along?',
      answer:
        'Yes, both. Under Account you can download a copy of what Rolish holds and delete all of it.',
    },
  ],
  hiring: [
    {
      ask: 'What does an applicant have to send?',
      answer:
        'An email, one worked-out idea for your team and a resume. Rolish helps them write it from their own facts, and they send it themselves.',
    },
    {
      ask: 'Do candidates see our notes?',
      answer:
        'Never. Only your company’s verified hiring team reads notes. A candidate sees where they stand, in neutral words.',
    },
    {
      ask: 'Does Rolish reject people for us?',
      answer:
        'No. A person on your team decides each time. There is no hidden score that turns people away.',
    },
    {
      ask: 'Who on the team can do what?',
      answer:
        'Everybody whose work email is checked can post roles, read applications and answer them.',
    },
  ],
};

/** Rolish as something to try, to come back to, and the way to see the tips again. */
export function HowItWorks({
  who,
  isPathHidden,
}: {
  who: 'candidate' | 'hiring';
  isPathHidden: boolean;
}) {
  const isCandidate = who === 'candidate';
  return (
    <Stack>
      <PageHeader
        title="How Rolish works"
        subtitle={isCandidate ? 'Try it with an example job.' : 'Try it with an example role.'}
        actions={
          <ButtonLink href={tourHref(who)} className={phone.wide}>
            <Icon name="flag" size="sm" />
            Take the tour
          </ButtonLink>
        }
      />
      {isCandidate ? <TryCandidate /> : <TryHiring />}
      <div className={phone.phone}>
        <SheetRows>
          <Link href={tourHref(who)} className={styles.tour}>
            <Icon name="flag" />
            <span>Take the tour</span>
            <Icon name="next" size="sm" />
          </Link>
        </SheetRows>
      </div>
      <div className={styles.more}>
        <section aria-labelledby="asked">
          <h2 id="asked">Good questions</h2>
          {ASKED[who].map((one, index) => (
            <details key={one.ask} open={index === 0} name="asked">
              <summary>
                {one.ask}
                <Icon name="down" size="sm" />
              </summary>
              <p>{one.answer}</p>
            </details>
          ))}
        </section>
        <aside className={isPathHidden ? styles.again : `${styles.again} ${phone.wide}`}>
          <h2>
            <span className={phone.wide}>Want a hand as you go?</span>
            <span className={phone.phone}>First steps</span>
          </h2>
          <p className={phone.wide}>Tips show one at a time, beside the button they are about.</p>
          <div className={styles.buttons}>
            {/* A phone shows no tips. */}
            <div className={phone.wide}>
              <ShowTipsAgain />
            </div>
            {isPathHidden ? <ShowPathAgain home={isCandidate ? '/home' : '/hiring'} /> : null}
          </div>
        </aside>
      </div>
    </Stack>
  );
}
