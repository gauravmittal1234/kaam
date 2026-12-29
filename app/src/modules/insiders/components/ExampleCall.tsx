'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui';
import { TOPIC_SHORT, type Topic } from '../constants';
import { TOPIC_ICON } from './FindInsiders';
import styles from './meet.module.css';

type Shown = Extract<Topic, 'team' | 'role' | 'interview_process' | 'profile_review'>;

const SAMPLE: Record<Shown, { ask: string; answer: string; after: string }> = {
  team: {
    ask: 'How does the team decide what to work on next?',
    answer:
      'Support reads us the week’s complaints on Monday. Whatever hurts most wins. If you like a long plan, you will find that hard.',
    after: 'You know what to ask the hiring manager, and whether you would enjoy it.',
  },
  role: {
    ask: 'What fills most of the day in this role?',
    answer:
      'Honestly, talking to banks. The job post says strategy. That is one day a week, maybe less.',
    after: 'You open your pitch with the partner work you have done, not the strategy.',
  },
  interview_process: {
    ask: 'What do people tend to prepare too little?',
    answer:
      'The part where you explain a choice you got wrong. People arrive with wins and nothing else.',
    after: 'You go in with one honest story ready.',
  },
  profile_review: {
    ask: 'What is unclear in my profile?',
    answer:
      'You say you “worked on” refunds. Did you run it? If you did, say so in the first line.',
    after: 'One line of your resume changes, and it reads like you.',
  },
};
const KINDS = Object.keys(SAMPLE) as Shown[];

/** What a call gives you, one question at a time. Nobody here is real, and the words say so. */
export function ExampleCall() {
  const [kind, setKind] = useState<Shown>('role');
  const shown = SAMPLE[kind];
  return (
    <figure className={styles.example} data-testid="example-call">
      <figcaption>
        <Icon name="info" size="sm" />
        An example. Nobody real said this
      </figcaption>
      <div className={styles.wants} role="group" aria-label="What the call is about">
        {KINDS.map((one) => (
          <button key={one} type="button" aria-pressed={one === kind} onClick={() => setKind(one)}>
            <Icon name={TOPIC_ICON[one]} size="sm" />
            {TOPIC_SHORT[one]}
          </button>
        ))}
      </div>
      <div key={kind} className={styles.talk} aria-live="polite">
        <p data-side="you">
          <b>You</b>
          {shown.ask}
        </p>
        <p data-side="them">
          <b>Someone who works there</b>
          {shown.answer}
        </p>
        <p data-side="after">
          <Icon name="check" size="sm" />
          <span>
            <b>After the call</b>
            {shown.after}
          </span>
        </p>
      </div>
    </figure>
  );
}
