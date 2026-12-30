'use client';

import { useState } from 'react';
import { Avatar, Button, Icon } from '@/components/ui';
import { DECLINE_STARTS, STAGE_NOTICE } from '@/modules/hiring/types';
import { Picks, Try } from './Try';
import styles from './try.module.css';

const ROLES = [
  { value: 'Product Manager', label: 'Product manager' },
  { value: 'Backend Engineer', label: 'Backend engineer' },
  { value: 'Product Designer', label: 'Product designer' },
] as const;
const PLACES = [
  { value: 'Bengaluru', label: 'Bengaluru' },
  { value: 'Pune', label: 'Pune' },
  { value: 'Remote in India', label: 'Remote' },
] as const;
const PAYS = [
  { value: 'stated', label: 'Say the pay' },
  { value: 'hidden', label: 'Leave it out' },
] as const;
type Role = (typeof ROLES)[number]['value'];
type Place = (typeof PLACES)[number]['value'];
type Pay = (typeof PAYS)[number]['value'];
type Answer = 'shortlist' | 'times' | 'decline';

/** Three made-up people for each role, each with one idea. */
const PEOPLE: Record<Role, { name: string; line: string; idea: string; opening: string }[]> = {
  'Product Manager': [
    {
      name: 'Rhea',
      line: '6 years, payments',
      idea: 'Ask for the bank later',
      opening:
        'Most people leave at the bank step. I would let them look around first, and ask for the bank when they send money for the first time.',
    },
    {
      name: 'Sameer',
      line: '4 years, marketplaces',
      idea: 'One price page, not three',
      opening:
        'Three plans make people compare. I would test one plan with two add-ons for a month, on new visitors only.',
    },
    {
      name: 'Tanvi',
      line: '8 years, health apps',
      idea: 'Win back people who left',
      opening:
        'I would write to everybody who stopped in the last quarter with the one thing that has changed since.',
    },
  ],
  'Backend Engineer': [
    {
      name: 'Rhea',
      line: '5 years, Go and Postgres',
      idea: 'Retry without paying twice',
      opening: 'I would give each payment a key of its own, so that trying again can never charge twice.',
    },
    {
      name: 'Sameer',
      line: '3 years, Java',
      idea: 'Half the pages at night',
      opening:
        'Most night alerts fix themselves. I would hold each for five minutes and wake somebody only if it is still there.',
    },
    {
      name: 'Tanvi',
      line: '7 years, data systems',
      idea: 'Reports that do not slow the shop',
      opening: 'Reports read the same database as orders. I would move them to a copy of it first.',
    },
  ],
  'Product Designer': [
    {
      name: 'Rhea',
      line: '5 years, consumer apps',
      idea: 'A first screen with one question',
      opening: 'The first screen asks for six things. I would ask one, and earn the rest.',
    },
    {
      name: 'Sameer',
      line: '4 years, from support',
      idea: 'Say what went wrong',
      opening:
        'Your error says “Something went wrong”. I listed the five that people meet most, and wrote what each should say.',
    },
    {
      name: 'Tanvi',
      line: '9 years, design systems',
      idea: 'Large text that still fits',
      opening: 'With large text on, the pay button leaves the screen. I drew the three screens that need it first.',
    },
  ],
}; // prettier-ignore

/** The words are the ones a real candidate reads. */
const TOLD: Record<Answer, { label: string; mark: string; told: string }> = {
  shortlist: { label: 'Shortlist', mark: 'Shortlisted', told: STAGE_NOTICE.shortlisted },
  times: { label: 'Interview', mark: 'Interview', told: STAGE_NOTICE.interview },
  decline: { label: 'Decline', mark: 'Declined', told: STAGE_NOTICE.not_moving_forward },
};

export function TryHiring({
  end = { href: '/hiring/roles', label: 'Go to your roles' },
}: {
  end?: { href: string; label: string };
}) {
  const [at, setAt] = useState(0);
  const [role, setRole] = useState<Role>('Product Manager');
  const [place, setPlace] = useState<Place>('Bengaluru');
  const [pay, setPay] = useState<Pay>('stated');
  const [open, setOpen] = useState(0);
  const [answer, setAnswer] = useState<Answer>('shortlist');
  const [line, setLine] = useState<string>(DECLINE_STARTS[0]);
  const [said, setSaid] = useState<Record<string, Answer>>({});
  const people = PEOPLE[role];
  const person = people[open] as (typeof people)[number];

  return (
    <Try
      at={at}
      onGo={setAt}
      end={end}
      steps={[
        {
          title: 'Say who you need',
          hint: 'A few choices make the posting. Change one and watch it.',
          stage: (
            <div className={styles.jobs}>
              <div className={styles.wants}>
                <Picks label="We need a" options={ROLES} picked={[role]} onPick={setRole} />
                <Picks label="In" options={PLACES} picked={[place]} onPick={setPlace} />
                <Picks label="Pay" options={PAYS} picked={[pay]} onPick={setPay} />
              </div>
              <div className={styles.sheet} aria-live="polite">
                <h3>{role}</h3>
                <p>Your company, {place}</p>
                <p className={styles.pay}>
                  {pay === 'stated' ? '₹32 to 45 lakh a year' : 'Pay not stated'}
                </p>
                <p className={styles.why} data-good={pay === 'stated' || undefined}>
                  {pay === 'stated'
                    ? 'It can be found by people who filter by pay.'
                    : 'People who filter by pay will not find it.'}
                </p>
              </div>
            </div>
          ),
        },
        {
          title: 'People bring an idea',
          hint: 'Each applicant works out one idea for your team. Open one.',
          stage: (
            <div className={styles.people}>
              <ul aria-label="Example applicants">
                {people.map((one, index) => (
                  <li key={one.name}>
                    <button
                      type="button"
                      aria-pressed={index === open}
                      onClick={() => setOpen(index)}
                    >
                      <Avatar name={one.name} />
                      <span>
                        <strong>{one.idea}</strong>
                        <small>
                          {one.name}, {one.line}
                        </small>
                      </span>
                      {said[one.name] ? <em>{TOLD[said[one.name] as Answer].mark}</em> : null}
                    </button>
                  </li>
                ))}
              </ul>
              <div className={styles.sheet} key={person.name} aria-live="polite">
                <h3>{person.idea}</h3>
                <p>{person.opening}</p>
                <ul className={styles.with}>
                  {(
                    [
                      ['send', 'Email'],
                      ['idea', 'Case study'],
                      ['file', 'Resume'],
                    ] as const
                  ).map(([icon, name]) => (
                    <li key={name}>
                      <Icon name={icon} size="sm" />
                      {name}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ),
        },
        {
          title: 'Answer, and see what they are told',
          hint: `Choose an answer for ${person.name}. Read it before it goes.`,
          stage: (
            <div className={styles.answer}>
              <div className={styles.answers} role="group" aria-label="Your answer">
                {(Object.keys(TOLD) as Answer[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={answer === key}
                    onClick={() => setAnswer(key)}
                  >
                    {TOLD[key].label}
                  </button>
                ))}
              </div>
              <figure className={styles.told} key={answer}>
                <figcaption>
                  <Avatar name={person.name} size="sm" />
                  What {person.name} reads
                </figcaption>
                <p>
                  {TOLD[answer].told}
                  {answer === 'decline' ? ` ${line}` : ''}
                </p>
              </figure>
              {answer === 'decline' ? (
                <Picks
                  label="And a kind line"
                  options={DECLINE_STARTS.map((one) => ({ value: one, label: one }))}
                  picked={[line as (typeof DECLINE_STARTS)[number]]}
                  onPick={setLine}
                />
              ) : null}
              <div className={styles.saying}>
                <Button
                  disabled={said[person.name] === answer}
                  onClick={() => setSaid((now) => ({ ...now, [person.name]: answer }))}
                >
                  <Icon name={said[person.name] === answer ? 'check' : 'send'} size="sm" />
                  {said[person.name] === answer ? `${person.name} knows` : `Tell ${person.name}`}
                </Button>
                <p role="status">
                  {said[person.name] === answer
                    ? 'Nobody is left waiting. Your notes stay with your team.'
                    : ''}
                </p>
              </div>
            </div>
          ),
        },
      ]}
    />
  );
}
