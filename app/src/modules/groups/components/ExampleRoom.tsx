'use client';

import { useState } from 'react';
import { Avatar, CompanyMark, Icon, Segmented } from '@/components/ui';
import styles from './room.module.css';

const KINDS = [
  { value: 'question', label: 'Question' },
  { value: 'job', label: 'Job' },
  { value: 'notes', label: 'Notes' },
] as const;
type Kind = (typeof KINDS)[number]['value'];

const SAMPLE: Record<
  Kind,
  { who: string; says: string; job?: { title: string; at: string }; answers: [string, string][] }
> = {
  question: {
    who: 'Nisha R.',
    says: 'They asked for my current pay in the first call. What do you say?',
    answers: [
      ['Omar K.', 'I say the range I am looking for, and ask for theirs.'],
      ['Divya S.', 'Same. Nobody has ended a call over it.'],
    ],
  },
  job: {
    who: 'Omar K.',
    says: 'Not for me, but it asks for pricing work. Two of you have that.',
    job: { title: 'Product Manager, Plans', at: 'Tall Tree' },
    answers: [['Nisha R.', 'Sending mine tonight. Thank you.']],
  },
  notes: {
    who: 'Divya S.',
    says: 'Case round done. They gave me a fee table and asked what I would change first. Bring one number you moved yourself.',
    answers: [['Omar K.', 'Mine is on Monday. This helps a lot.']],
  },
};

/** What a group feels like once people are in it. Nobody here is real, and the words say so. */
export function ExampleRoom() {
  const [kind, setKind] = useState<Kind>('question');
  const shown = SAMPLE[kind];
  return (
    <figure className={styles.example} data-testid="example-room">
      <figcaption>
        <Icon name="info" size="sm" />
        An example, with made-up people
      </figcaption>
      <Segmented label="What people share" options={[...KINDS]} current={kind} onChange={setKind} />
      <div key={kind} className={styles.sample}>
        <div className={styles.said}>
          <Avatar name={shown.who} />
          <div>
            <b>{shown.who}</b>
            <p>{shown.says}</p>
            {shown.job ? (
              <div className={styles.sampleJob}>
                <CompanyMark name={shown.job.at} size="sm" />
                <span>
                  <b>{shown.job.title}</b>
                  {shown.job.at}
                </span>
              </div>
            ) : null}
          </div>
        </div>
        <ul>
          {shown.answers.map(([who, says]) => (
            <li key={who} className={styles.said}>
              <Avatar name={who} size="sm" />
              <div>
                <b>{who}</b>
                <p>{says}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
