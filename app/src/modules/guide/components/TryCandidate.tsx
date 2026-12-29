'use client';

import { useState } from 'react';
import { Fit } from '@/components/job-card';
import { Avatar, Button, CompanyMark, Icon, Segmented, useReorder } from '@/components/ui';
import { rankJobs, SKILLS, type City, type Skill, type TryJob } from './try-jobs';
import { Picks, Try } from './Try';
import styles from './try.module.css';

type Paper = 'email' | 'study' | 'resume';
type Source = 'resume' | 'posting' | 'you';

const CITIES = [
  { value: 'Bengaluru', label: 'Bengaluru' },
  { value: 'Pune', label: 'Pune' },
  { value: 'Remote', label: 'Remote' },
] as const;
const PAY = [
  { value: '20', label: '₹20 lakh' },
  { value: '30', label: '₹30 lakh' },
  { value: '40', label: '₹40 lakh' },
] as const;

/** Where each marked line comes from. Rolish keeps the same trail for a real pitch. */
const SOURCE: Record<Source, { from: string; text: string }> = {
  resume: {
    from: 'From your resume',
    text: 'Cut checkout drop-off from 31% to 22% in two quarters.',
  },
  posting: {
    from: 'From the job’s own posting',
    text: 'You will own the numbers for the first thirty days of a new customer.',
  },
  you: { from: 'Yours', text: 'You wrote this line. Rolish leaves it as it is.' },
};

export function TryCandidate({
  end = { href: '/matches', label: 'See your own jobs' },
}: {
  end?: { href: string; label: string };
}) {
  const [at, setAt] = useState(0);
  const [skills, setSkills] = useState<Skill[]>(['SQL', 'Pricing']);
  const [city, setCity] = useState<City>('Bengaluru');
  const [pay, setPay] = useState<string>('30');
  const [jobId, setJobId] = useState<string | null>(null);
  const [isSent, setSent] = useState(false);
  const ranked = rankJobs({ skills, city, pay: Number(pay) });
  const job = ranked.find((one) => one.id === jobId) ?? (ranked[0] as TryJob & { score: number });
  const choose = (id: string) => {
    setJobId(id);
    setSent(false);
    setAt(1);
  };

  return (
    <Try
      at={at}
      onGo={setAt}
      end={end}
      steps={[
        {
          title: 'Jobs that fit come to you',
          hint: 'Change what you have and want. The list sorts itself. Then pick a job.',
          stage: (
            <Jobs
              skills={skills}
              city={city}
              pay={pay}
              onSkill={(skill) =>
                setSkills((now) =>
                  now.includes(skill) ? now.filter((one) => one !== skill) : [...now, skill],
                )
              }
              onCity={setCity}
              onPay={setPay}
              jobs={ranked}
              onPick={choose}
            />
          ),
        },
        {
          title: 'We write it, you change it',
          hint: 'Press a marked line to see where it comes from.',
          stage: <Papers job={job} />,
        },
        {
          title: 'It goes when you press Send',
          hint: 'Not before. Read who it is for, then send it.',
          stage: <Send job={job} isSent={isSent} onSend={() => setSent(true)} />,
        },
        {
          title: 'Then you follow it here',
          hint: 'Pull the days along.',
          stage: <Days job={job} />,
        },
      ]}
    />
  );
}

function Jobs({
  skills,
  city,
  pay,
  onSkill,
  onCity,
  onPay,
  jobs,
  onPick,
}: {
  skills: Skill[];
  city: City;
  pay: string;
  onSkill: (skill: Skill) => void;
  onCity: (city: City) => void;
  onPay: (pay: string) => void;
  jobs: ReturnType<typeof rankJobs>;
  onPick: (id: string) => void;
}) {
  const list = useReorder<HTMLUListElement>(jobs.map((job) => job.id).join());
  return (
    <div className={styles.jobs}>
      <div className={styles.wants}>
        <Picks
          label="You know"
          options={SKILLS.map((skill) => ({ value: skill, label: skill }))}
          picked={skills}
          onPick={onSkill}
        />
        <Picks label="You want" options={CITIES} picked={[city]} onPick={onCity} />
        <Picks label="At least" options={PAY} picked={[pay as '20']} onPick={onPay} />
      </div>
      <ul ref={list} className={styles.ranked} aria-label="Example jobs, best fit first">
        {jobs.map((job) => (
          <li key={job.id} data-move-key={job.id}>
            <CompanyMark name={job.company} />
            <div>
              <button type="button" onClick={() => onPick(job.id)}>
                {job.title}
              </button>
              <p>
                {job.company}, {job.city}. ₹{job.pay} lakh
              </p>
              <p className={styles.why} data-good={job.hasAll || undefined}>
                {job.why}
              </p>
            </div>
            <Fit score={job.score} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Papers({ job }: { job: TryJob }) {
  const [paper, setPaper] = useState<Paper>('email');
  const [source, setSource] = useState<Source>('resume');
  const [own, setOwn] = useState('I would like to talk this week.');
  const from = (kind: Source, text: string) => (
    <button
      type="button"
      className={styles.marked}
      aria-pressed={source === kind}
      onClick={() => setSource(kind)}
    >
      {text}
    </button>
  );
  return (
    <div className={styles.papers}>
      <div className={styles.paper}>
        <Segmented
          label="Part of the pitch"
          options={[
            { value: 'email', label: 'Email' },
            { value: 'study', label: 'Case study' },
            { value: 'resume', label: 'Resume' },
          ]}
          current={paper}
          onChange={(next) => {
            setPaper(next);
            setSource(next === 'study' ? 'posting' : 'resume');
          }}
        />
        {paper === 'email' ? (
          <div className={styles.sheet} key="email">
            <h3>{job.title}: an idea for the first thirty days</h3>
            <p>Hello,</p>
            <p>
              {from('resume', 'I cut checkout drop-off from 31% to 22% in two quarters.')} Your
              posting says {from('posting', 'this person owns the first thirty days')}, so I worked
              out what I would try first at {job.company}.
            </p>
            <label className={styles.own}>
              <span className="visually-hidden">The last line, yours to change</span>
              <input
                value={own}
                maxLength={80}
                onFocus={() => setSource('you')}
                onChange={(event) => setOwn(event.target.value)}
              />
              <Icon name="edit" size="sm" />
            </label>
          </div>
        ) : paper === 'study' ? (
          <div className={styles.sheet} key="study">
            <h3>Where new customers stop, and what to try</h3>
            <ol className={styles.funnel} aria-label="An example funnel, out of 100">
              {(
                [
                  ['Signed up', 100],
                  ['Added a bank', 64],
                  ['First payment', 41],
                ] as const
              ).map(([name, value]) => (
                <li key={name}>
                  <span>{name}</span>
                  <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                    <rect width={value} height="10" />
                  </svg>
                  <b>{value}</b>
                </li>
              ))}
            </ol>
            <p>
              Since {from('posting', 'the role owns the first thirty days')}, I would start at the
              bank step. {from('resume', 'The last time, fewer fields did most of the work.')}
            </p>
          </div>
        ) : (
          <div className={styles.sheet} key="resume">
            <h3>Your resume, in the order this job reads it</h3>
            <ul className={styles.lines}>
              <li>{from('resume', 'Cut checkout drop-off from 31% to 22% in two quarters.')}</li>
              <li>Ran the pricing test for annual plans.</li>
              <li>Led a team of six across design and engineering.</li>
            </ul>
            <p>The same facts as always. Only the order and the length change.</p>
          </div>
        )}
      </div>
      <aside className={styles.source} aria-live="polite" key={source}>
        <Icon name={source === 'you' ? 'edit' : source === 'posting' ? 'briefcase' : 'file'} />
        <h3>{SOURCE[source].from}</h3>
        <p>{SOURCE[source].text}</p>
        {source === 'you' ? null : (
          <small>Rolish writes from your facts and the posting, and shows you which.</small>
        )}
      </aside>
    </div>
  );
}

function Send({ job, isSent, onSend }: { job: TryJob; isSent: boolean; onSend: () => void }) {
  return (
    <div className={styles.send} data-sent={isSent || undefined}>
      <div className={styles.letter}>
        <p>
          <span>To</span>
          <Avatar name="Rhea K" size="sm" />
          <b>Rhea K.</b> hires for this job at {job.company}
        </p>
        <p>
          <span>From</span>
          <b>Your own Gmail</b>
        </p>
        <p>
          <span>With</span>
          Case study and resume
        </p>
        <svg className={styles.plane} viewBox="0 0 48 48" aria-hidden="true">
          <path d="M4 22 44 4 30 44l-8-16z" />
          <path d="M22 28 44 4" />
        </svg>
      </div>
      <div role="status" className={styles.sentWord}>
        {isSent ? (
          <>
            <strong>Gone. Your yes sent it.</strong>
            <span>A real one is now in your Sent folder, and the answer comes to your inbox.</span>
          </>
        ) : (
          <>
            <strong>Still only yours.</strong>
            <span>You can leave it here for a week and nothing goes out.</span>
          </>
        )}
      </div>
      <Button disabled={isSent} onClick={onSend}>
        <Icon name={isSent ? 'check' : 'send'} size="sm" />
        {isSent ? 'Sent' : 'Send it'}
      </Button>
    </div>
  );
}

const DAYS = 10;
const EVENTS = [
  { day: 0, icon: 'send', title: 'Sent', text: 'It stands under Applications.' },
  {
    day: 4,
    icon: 'clock',
    title: 'No answer yet',
    text: 'A follow-up is written for you. It waits for your yes.',
  },
  {
    day: 6,
    icon: 'chat',
    title: 'Rhea answers',
    text: '“Can you talk on Thursday?” It shows here and in your Gmail.',
  },
  {
    day: 8,
    icon: 'calendar',
    title: 'Interview on Thursday',
    text: 'Practise the questions for this job, aloud or typed.',
  },
  {
    day: 10,
    icon: 'star',
    title: 'An offer',
    text: 'Lay it beside your others before you answer.',
  },
] as const;

function Days({ job }: { job: TryJob }) {
  const [day, setDay] = useState(4);
  const now = EVENTS.filter((event) => event.day <= day);
  const last = now.at(-1) as (typeof EVENTS)[number];
  return (
    <div className={styles.days}>
      <div className={styles.dayNow} key={last.title} aria-live="polite">
        <span>
          <Icon name={last.icon} />
        </span>
        <div>
          <small>
            {job.title}, {job.company}
          </small>
          <h3>{last.title}</h3>
          <p>{last.text}</p>
        </div>
      </div>
      <label className={styles.scrub}>
        <span>
          Day <b>{day}</b>
        </span>
        <input
          type="range"
          min={0}
          max={DAYS}
          value={day}
          aria-valuetext={`Day ${day}: ${last.title}`}
          onChange={(event) => setDay(Number(event.target.value))}
        />
      </label>
      <ol className={styles.marks}>
        {EVENTS.map((event) => (
          <li key={event.title} data-done={event.day <= day || undefined}>
            <button type="button" onClick={() => setDay(event.day)}>
              {event.title}
              <small>Day {event.day}</small>
            </button>
          </li>
        ))}
      </ol>
      <p className={styles.small}>One example. Every search takes its own time.</p>
    </div>
  );
}
