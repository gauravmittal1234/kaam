'use client';

import { useState, type ReactNode } from 'react';
import { Fit } from '@/components/job-card';
import { Avatar, Icon, Segmented, type IconName } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { STAGE_NOTICE } from '@/modules/hiring/types';
import type { TourPicture as Kind } from '../tour/stops';
import styles from './tour-pictures.module.css';

/** What a stop shows while the page has nothing of the kind yet. Each says that it is an example. */
function Example({ children, isPlain }: { children: ReactNode; isPlain?: boolean }) {
  return (
    <figure className={styles.example} data-plain={isPlain || undefined}>
      {children}
      <figcaption>Example</figcaption>
    </figure>
  );
}

const Lines = ({ of }: { of: number }) => (
  <span className={styles.lines} aria-hidden="true">
    {Array.from({ length: of }, (_, index) => (
      <i key={index} />
    ))}
  </span>
);

function Jobs() {
  const jobs = [
    { title: 'Senior Product Manager', place: 'Bengaluru, ₹45 to 60 lakh', score: 92 },
    { title: 'Growth Lead', place: 'Remote, ₹38 to 50 lakh', score: 81 },
    { title: 'Product Analyst', place: 'Pune, ₹24 to 32 lakh', score: 64 },
  ];
  return (
    <Example>
      <ul className={styles.jobs}>
        {jobs.map((job) => (
          <li key={job.title}>
            <div>
              <b>{job.title}</b>
              <small>{job.place}</small>
            </div>
            <Fit score={job.score} />
          </li>
        ))}
      </ul>
    </Example>
  );
}

function Why() {
  return (
    <Example>
      <ul className={styles.why}>
        <li>
          <Icon name="check" size="sm" />
          <p>
            <small>They ask</small>Has run pricing tests
            <small>Your resume</small>“Tested three price points over two quarters”
          </p>
        </li>
        <li data-gap="">
          <Icon name="info" size="sm" />
          <p>
            <small>They ask</small>Has managed a team
            <small>Not in your resume yet</small>
          </p>
        </li>
      </ul>
    </Example>
  );
}

type Paper = 'email' | 'study' | 'resume';
const PAPERS: Record<Paper, { title: string; text: string }> = {
  email: {
    title: 'An idea for the first thirty days',
    text: 'I cut checkout drop-off from 31% to 22% in two quarters. Here is what I would try first for you.',
  },
  study: {
    title: 'Ask for the bank later',
    text: 'Most people leave at the bank step. Let them look around first, and measure who comes back.',
  },
  resume: {
    title: 'Ordered for this job',
    text: 'Pricing and checkout stand first, because that is what the posting asks for.',
  },
};
function Papers() {
  const [paper, setPaper] = useState<Paper>('email');
  return (
    <Example>
      <Segmented
        label="Part of the pitch"
        isBlock
        options={[
          { value: 'email', label: 'Email' },
          { value: 'study', label: 'Case study' },
          { value: 'resume', label: 'Resume' },
        ]}
        current={paper}
        onChange={setPaper}
      />
      <div className={styles.sheet} key={paper} aria-live="polite">
        <b>{PAPERS[paper].title}</b>
        <p>{PAPERS[paper].text}</p>
        <Lines of={2} />
      </div>
    </Example>
  );
}

function Send({ name }: { name: string | null }) {
  return (
    <Example>
      <dl className={styles.letter}>
        <div>
          <dt>From</dt>
          <dd>{name ?? 'You'}</dd>
        </div>
        <div>
          <dt>To</dt>
          <dd>The person hiring</dd>
        </div>
      </dl>
      <ol className={styles.steps}>
        <li data-done="">
          <Icon name="check" size="sm" />
          We draft
        </li>
        <li data-done="">
          <Icon name="check" size="sm" />
          You read it
        </li>
        <li>
          <Icon name="send" size="sm" />
          You send it
        </li>
      </ol>
    </Example>
  );
}

function Web({ name }: { name: string | null }) {
  return (
    <Example isPlain>
      <div className={styles.browser} aria-hidden="true">
        <span>
          <i />
          <i />
          <i />
        </span>
        <div>
          <b>{name ?? 'Your name'}</b>
          <small>What you do best, in one line</small>
          <ul>
            <li />
            <li />
            <li />
          </ul>
        </div>
      </div>
    </Example>
  );
}

const BARS = [5, 9, 14, 8, 17, 22, 12, 18, 9, 15, 20, 11, 6, 13, 19, 10, 7, 12, 5, 8];
function Practice() {
  return (
    <Example>
      <p className={styles.ask}>Tell me about a number you moved.</p>
      <svg className={styles.voice} viewBox="0 0 200 24" aria-hidden="true">
        {BARS.map((height, index) => (
          <rect
            key={index}
            x={index * 10 + 2}
            y={12 - height / 2}
            width="5"
            height={height}
            rx="2.5"
          />
        ))}
      </svg>
      <ul className={styles.notes}>
        <li>
          <Icon name="check" size="sm" />
          You said the number and what you did
        </li>
        <li data-change="">
          <Icon name="edit" size="sm" />
          Change one thing: start with the result
        </li>
      </ul>
    </Example>
  );
}

function Network() {
  return (
    <Example>
      <div className={styles.known}>
        <Avatar name="Tanvi" />
        <div>
          <b>Tanvi works there</b>
          <small>You worked together. Ask for a word about the team.</small>
        </div>
      </div>
      <div className={styles.known}>
        <span className={styles.group}>
          <Icon name="people" />
        </span>
        <div>
          <b>Product people in Pune</b>
          <small>A group that reads each other’s case studies.</small>
        </div>
      </div>
    </Example>
  );
}

function Replies({ name }: { name: string | null }) {
  return (
    <Example>
      <div className={styles.chat}>
        <p>{name ? `Hi ${name}, we` : 'We'} liked your idea. Can you talk on Thursday at 4?</p>
        <p data-own="">Yes, Thursday at 4 works.</p>
      </div>
    </Example>
  );
}

function Role() {
  return (
    <Example>
      <p className={styles.wanted}>
        We need a <span>product manager</span>, working from <span>Bengaluru</span>, with{' '}
        <span>5 years</span> behind them.
      </p>
    </Example>
  );
}

const SCORES = {
  you: { Rhea: [4, 3, 2], Sameer: [2, 3, 4] },
  team: { Rhea: [4, 4, 3], Sameer: [2, 2, 4] },
} as const;
const ASKED = ['The idea', 'Pricing', 'Leading'] as const;
function Compare() {
  const [whose, setWhose] = useState<keyof typeof SCORES>('you');
  return (
    <Example>
      <Segmented
        label="Whose scores"
        isBlock
        options={[
          { value: 'you', label: 'Your scores' },
          { value: 'team', label: 'The team' },
        ]}
        current={whose}
        onChange={setWhose}
      />
      <table className={styles.compare} aria-live="polite">
        <thead>
          <tr>
            <td />
            {(['Rhea', 'Sameer'] as const).map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ASKED.map((ask, row) => (
            <tr key={ask}>
              <th scope="row">{ask}</th>
              {(['Rhea', 'Sameer'] as const).map((name) => {
                const score = SCORES[whose][name][row] ?? 0;
                return (
                  <td key={name}>
                    <span className={styles.dots} aria-hidden="true">
                      {[1, 2, 3, 4].map((dot) => (
                        <i key={dot} data-on={dot <= score || undefined} />
                      ))}
                    </span>
                    <span className="visually-hidden">{score} of 4</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Example>
  );
}

const TOLD = {
  shortlist: { label: 'Shortlist', told: STAGE_NOTICE.shortlisted },
  interview: { label: 'Interview', told: STAGE_NOTICE.interview },
  decline: { label: 'Decline', told: STAGE_NOTICE.not_moving_forward },
} as const;
function Told() {
  const [answer, setAnswer] = useState<keyof typeof TOLD>('shortlist');
  return (
    <Example>
      <Segmented
        label="Your answer"
        isBlock
        options={(['shortlist', 'interview', 'decline'] as const).map((value) => ({
          value,
          label: TOLD[value].label,
        }))}
        current={answer}
        onChange={setAnswer}
      />
      <div className={styles.told} aria-live="polite">
        <Avatar name="Rhea" size="sm" />
        <div key={answer}>
          <small>What Rhea reads</small>
          <p>{TOLD[answer].told}</p>
        </div>
      </div>
    </Example>
  );
}

function Person() {
  return (
    <Example>
      <div className={styles.known}>
        <span className={styles.group}>
          <Icon name="user" />
        </span>
        <div>
          <b>Product manager, 6 years</b>
          <small>Bengaluru or remote. Name shown once you both say yes.</small>
        </div>
      </div>
      <ul className={styles.skills}>
        <li>
          <Icon name="check" size="sm" />
          Pricing
        </li>
        <li>
          <Icon name="check" size="sm" />
          SQL
        </li>
        <li data-gap="">Leading a team</li>
      </ul>
    </Example>
  );
}

function Company() {
  return (
    <Example>
      <div className={styles.known}>
        <span className={styles.group}>
          <Icon name="briefcase" />
        </span>
        <div>
          <b>Your company</b>
          <small>What you do, in your own words</small>
        </div>
      </div>
      <div className={styles.team}>
        <Avatar name="Rhea" size="sm" />
        <Avatar name="Sameer" size="sm" />
        <span aria-hidden="true">
          <Icon name="plus" size="sm" />
        </span>
        <small>Your team reads the same applicants</small>
      </div>
    </Example>
  );
}

export function TourPicture({ kind, name }: { kind: Kind; name: string | null }) {
  switch (kind) {
    case 'jobs':
      return <Jobs />;
    case 'why':
      return <Why />;
    case 'papers':
      return <Papers />;
    case 'send':
      return <Send name={name} />;
    case 'web':
      return <Web name={name} />;
    case 'practice':
      return <Practice />;
    case 'network':
      return <Network />;
    case 'replies':
      return <Replies name={name} />;
    case 'role':
      return <Role />;
    case 'compare':
      return <Compare />;
    case 'told':
      return <Told />;
    case 'person':
      return <Person />;
    case 'company':
      return <Company />;
  }
}

/** The road of the tour, one mark for each part of the app it stops at. */
const ROAD: Record<AccountKind, readonly IconName[]> = {
  candidate: ['search', 'idea', 'send', 'file', 'people', 'chat'],
  hiring: ['edit', 'idea', 'check', 'chat', 'search', 'people'],
};
export function WelcomePicture({ side }: { side: AccountKind }) {
  return (
    <div className={styles.road} aria-hidden="true">
      <svg viewBox="0 0 480 132" preserveAspectRatio="xMidYMid slice">
        <path d="M-10 92 C 40 92 40 48 90 48 S 130 88 170 88 S 210 44 250 44 S 290 84 330 84 S 370 48 410 48 S 460 60 500 40" />
      </svg>
      <ol>
        {ROAD[side].map((icon) => (
          <li key={icon}>
            <Icon name={icon} />
          </li>
        ))}
      </ol>
    </div>
  );
}
