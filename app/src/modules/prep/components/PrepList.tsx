import Link from 'next/link';
import {
  Badge,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  type BadgeTone,
  type IconName,
} from '@/components/ui';
import { JobCard } from '@/components/job-card';
import { writeMoment } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import type { CompanyLogos } from '@/modules/companies';
import type { OwnInterview } from '@/modules/interviews';
import type { PitchSummary } from '@/modules/pitch';
import { countdown } from '../countdown';
import type { PrepListItem, PrepSummary } from '../types';
import { SaidRing } from './Practise';
import { PrepareForRoleButton } from './PrepControls';
import { keyOf } from './store-key';
import phone from '@/components/ui/phone.module.css';
import styles from './list.module.css';

const STATUS: Record<
  Exclude<PrepSummary['status'], 'failed'>,
  { text: string; tone: BadgeTone }
> = {
  researching: { text: 'Researching', tone: 'indigo' },
  writing: { text: 'Writing', tone: 'indigo' },
  ready: { text: 'Ready', tone: 'green' },
};

/** One thing to walk into: an interview still to prepare for, or a pack already made. */
export type Coming =
  { kind: 'interview'; interview: OwnInterview } | { kind: 'prep'; prep: PrepListItem };

const startOf = (item: Coming) =>
  item.kind === 'prep' ? item.prep.startsAt : item.interview.startsAt;

/** Nearest first. What has no time, or is over, comes after. */
export function inOrder(items: Coming[], now: Date): Coming[] {
  const rank = (item: Coming) => {
    const at = startOf(item);
    return at && at >= now ? at.getTime() : Infinity;
  };
  return [...items].sort((a, b) => {
    const [first, second] = [rank(a), rank(b)];
    return first === second ? 0 : first - second;
  });
}

/** What pressing a card leads to, in the words of its button. */
function wayOn(item: Coming, needsJob: ReadonlySet<number>): string {
  if (item.kind === 'interview') return 'Prepare me';
  if (item.prep.status === 'failed') {
    return needsJob.has(item.prep.id) ? 'Add the job description' : 'Try again';
  }
  return item.prep.status === 'ready' ? 'Open' : 'See how far it is';
}

export function ComingList({
  items,
  logos,
  now,
  needsJob,
}: {
  items: Coming[];
  logos: CompanyLogos;
  now: Date;
  /** The preparations that failed for want of a job description. */
  needsJob: ReadonlySet<number>;
}) {
  return (
    <ul className={styles.cards} aria-label="Your interviews" data-testid="prep-list">
      {inOrder(items, now).map((item, index) => {
        const it = item.kind === 'prep' ? item.prep : item.interview;
        const off = it.startsAt ? countdown(it.startsAt, now) : null;
        const isNext = index === 0 && off !== null && off !== 'Done';
        const state =
          item.kind === 'prep' && item.prep.status !== 'failed' ? STATUS[item.prep.status] : null;
        const ready = item.kind === 'prep' && item.prep.status === 'ready' ? item.prep : null;
        return (
          <li
            key={`${item.kind}-${it.id}`}
            className={styles.card}
            data-next={isNext || undefined}
            data-testid={item.kind === 'prep' ? 'prep-item' : 'prep-upcoming'}
          >
            <div className={styles.top}>
              <CompanyMark
                name={it.companyName}
                logo={logos.get(it.companyId ?? 0) ?? null}
                size="lg"
              />
              {off && off !== 'Done' ? <strong className={styles.off}>{off}</strong> : null}
            </div>
            <div>
              <h2>
                <Link
                  href={item.kind === 'prep' ? `/prep/${it.id}` : `/prep/new?interview=${it.id}`}
                >
                  {item.kind === 'prep' ? null : (
                    <span className="visually-hidden">Prepare for </span>
                  )}
                  {it.roleTitle}
                </Link>
              </h2>
              <p>{shownName(it.companyName)}</p>
              <p>
                {it.startsAt
                  ? `${writeMoment(it.startsAt)}, India time`
                  : item.kind === 'prep'
                    ? null
                    : 'Time not fixed yet'}
              </p>
            </div>
            <div className={styles.foot}>
              {state ? <Badge tone={state.tone}>{state.text}</Badge> : null}
              {ready ? <SaidRing storeKey={keyOf(ready.id, ready.writtenAt, 'said')} /> : null}
              <span className={styles.go} aria-hidden="true">
                {wayOn(item, needsJob)}
                <Icon name="next" size="sm" />
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Jobs they have a pitch for, sent or not, and have prepared nothing for: the likeliest next interviews. */
export function PitchedJobs({ pitches, logos }: { pitches: PitchSummary[]; logos?: CompanyLogos }) {
  return (
    <Card data-edge data-testid="prep-pitched">
      <CardHeader
        title="Jobs you are going for"
        subtitle={<span className={phone.wide}>Be ready before they call.</span>}
      />
      <ul className={styles.jobs} aria-label="Jobs you are going for">
        {pitches.map((pitch) => (
          <JobCard
            key={pitch.id}
            look="row"
            level={3}
            company={pitch.companyName}
            logo={logos?.get(pitch.companyId)}
            title={pitch.roleTitle}
            actions={
              <PrepareForRoleButton
                roleId={pitch.roleId}
                roleTitle={pitch.roleTitle}
                prepId={null}
              />
            }
          />
        ))}
      </ul>
    </Card>
  );
}

/** Pick one of the coming interviews, or any other company. */
export function InterviewPicks({
  interviews,
  logos,
  pickedId,
  now,
}: {
  interviews: OwnInterview[];
  logos: CompanyLogos;
  pickedId: number | null;
  now: Date;
}) {
  if (interviews.length === 0) return null;
  return (
    <nav className={styles.picks} aria-label="Which interview?">
      {interviews.map((interview) => (
        <Link
          key={interview.id}
          href={`/prep/new?interview=${interview.id}`}
          scroll={false}
          aria-current={interview.id === pickedId ? 'true' : undefined}
        >
          <CompanyMark
            name={interview.companyName}
            logo={logos.get(interview.companyId ?? 0) ?? null}
          />
          <span>
            <b>{shownName(interview.companyName)}</b>
            <small>{interview.roleTitle}</small>
            <small>
              {interview.startsAt ? countdown(interview.startsAt, now) : 'Time not fixed yet'}
            </small>
          </span>
        </Link>
      ))}
      <Link href="/prep/new" scroll={false} aria-current={pickedId === null ? 'true' : undefined}>
        <span className={styles.other}>
          <Icon name="plus" />
        </span>
        <span>
          <b>Another company</b>
          <small>On Rolish or not</small>
        </span>
      </Link>
    </nav>
  );
}

const GET: { icon: IconName; title: string; text: string }[] = [
  { icon: 'clock', title: 'A briefing', text: 'To read in 5, 15 or 60 minutes' },
  { icon: 'briefcase', title: 'The company', text: 'Researched now, a source for each fact' },
  { icon: 'chat', title: 'Questions to expect', text: 'Say them aloud, then see a plan' },
  { icon: 'eye', title: 'Questions to ask', text: 'And what a good answer sounds like' },
  { icon: 'idea', title: 'Estimates and cases', text: 'Worked out, step by step' },
  { icon: 'mic', title: 'A practice interview', text: 'With these questions, out loud' },
];

/** Beside the form: the parts a preparation holds. */
export function WhatYouGet() {
  return (
    <section className={styles.get}>
      <h2>What you get</h2>
      <ul>
        {GET.map((item) => (
          <li key={item.title}>
            <Icon name={item.icon} />
            <span>
              <strong>{item.title}</strong>
              <small>{item.text}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
