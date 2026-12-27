import Link from 'next/link';
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  type BadgeTone,
  type IconName,
} from '@/components/ui';
import { panelStyles as panel } from '@/components/forms';
import { writeMoment } from '@/lib/india-time';
import type { CompanyLogos } from '@/modules/companies';
import type { OwnInterview } from '@/modules/interviews';
import type { PitchSummary } from '@/modules/pitch';
import { PrepareForRoleButton } from './PrepControls';
import type { PrepListItem, PrepSummary } from '../types';
import styles from './prep.module.css';

const STATUS: Record<PrepSummary['status'], { text: string; tone: BadgeTone }> = {
  researching: { text: 'Researching', tone: 'indigo' },
  writing: { text: 'Writing', tone: 'indigo' },
  ready: { text: 'Ready', tone: 'green' },
  failed: { text: 'Did not finish', tone: 'red' },
};

export function PrepList({ preps, logos }: { preps: PrepListItem[]; logos?: CompanyLogos }) {
  return preps.map((prep) => (
    <section key={prep.id} className={styles.row} data-testid="prep-item">
      <CompanyMark name={prep.companyName} logo={logos?.get(prep.companyId ?? 0)} />
      <div className={styles.rowWords}>
        <h3>
          <Link href={`/prep/${prep.id}`}>{prep.roleTitle}</Link>
        </h3>
        <p>{prep.companyName}</p>
        {prep.startsAt ? (
          <p className={panel.small}>Interview on {writeMoment(prep.startsAt)}, India time</p>
        ) : null}
      </div>
      <Badge tone={STATUS[prep.status].tone}>{STATUS[prep.status].text}</Badge>
    </section>
  ));
}

export function UpcomingInterviews({
  interviews,
  logos,
}: {
  interviews: OwnInterview[];
  logos?: CompanyLogos;
}) {
  return (
    <Card data-testid="prep-upcoming">
      <CardHeader title="Your coming interviews" />
      {interviews.map((interview) => (
        <section key={interview.id} className={styles.row}>
          <CompanyMark name={interview.companyName} logo={logos?.get(interview.companyId ?? 0)} />
          <div className={styles.rowWords}>
            <h3>{interview.roleTitle}</h3>
            <p>{interview.companyName}</p>
            <p className={panel.small}>
              {interview.startsAt
                ? `${writeMoment(interview.startsAt)}, India time`
                : 'Time not fixed yet'}
            </p>
          </div>
          <ButtonLink href={`/prep/new?interview=${interview.id}`} size="sm">
            Prepare<span className="visually-hidden"> for {interview.companyName}</span>
          </ButtonLink>
        </section>
      ))}
    </Card>
  );
}

/** Jobs they wrote to and have prepared nothing for: the likeliest next interviews. */
export function PitchedJobs({ pitches, logos }: { pitches: PitchSummary[]; logos?: CompanyLogos }) {
  return (
    <Card data-testid="prep-pitched">
      <CardHeader title="Jobs you pitched for" subtitle="Be ready before they call." />
      {pitches.map((pitch) => (
        <section key={pitch.id} className={styles.row}>
          <CompanyMark name={pitch.companyName} logo={logos?.get(pitch.companyId)} />
          <div className={styles.rowWords}>
            <h3>{pitch.roleTitle}</h3>
            <p>{pitch.companyName}</p>
          </div>
          <PrepareForRoleButton roleId={pitch.roleId} roleTitle={pitch.roleTitle} prepId={null} />
        </section>
      ))}
    </Card>
  );
}

const GET: { icon: IconName; title: string; text: string }[] = [
  { icon: 'briefcase', title: 'The company', text: 'Researched now, with a source for each fact.' },
  {
    icon: 'chat',
    title: 'Questions to expect',
    text: 'From your resume and this job, with a plan for each answer.',
  },
  {
    icon: 'eye',
    title: 'Questions to ask',
    text: 'And what a good or a worrying answer sounds like.',
  },
  { icon: 'idea', title: 'Estimates and cases', text: 'To work through on paper before the day.' },
];

/** Beside the list and the form: what a preparation holds. */
export function WhatYouGet() {
  return (
    <Card>
      <CardHeader title="What you get" />
      <ul className={styles.get}>
        {GET.map((item) => (
          <li key={item.title}>
            <Icon name={item.icon} />
            <span>
              <strong>{item.title}</strong>
              {item.text}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
