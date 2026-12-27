import Link from 'next/link';
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  Icon,
  type BadgeTone,
  type IconName,
} from '@/components/ui';
import { JobCard } from '@/components/job-card';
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
  return (
    <ul className={styles.jobs} aria-label="Your preparation">
      {preps.map((prep) => (
        <JobCard
          key={prep.id}
          look="row"
          level={3}
          data-testid="prep-item"
          company={prep.companyName}
          logo={logos?.get(prep.companyId ?? 0)}
          title={<Link href={`/prep/${prep.id}`}>{prep.roleTitle}</Link>}
          detail={
            prep.startsAt ? `Interview on ${writeMoment(prep.startsAt)}, India time` : undefined
          }
          hasLongDetail
          status={<Badge tone={STATUS[prep.status].tone}>{STATUS[prep.status].text}</Badge>}
        />
      ))}
    </ul>
  );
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
      <ul className={styles.jobs} aria-label="Your coming interviews">
        {interviews.map((interview) => (
          <JobCard
            key={interview.id}
            look="row"
            level={3}
            company={interview.companyName}
            logo={logos?.get(interview.companyId ?? 0)}
            title={interview.roleTitle}
            detail={
              interview.startsAt
                ? `${writeMoment(interview.startsAt)}, India time`
                : 'Time not fixed yet'
            }
            hasLongDetail
            actions={
              <ButtonLink href={`/prep/new?interview=${interview.id}`} size="sm">
                Prepare<span className="visually-hidden"> for {interview.companyName}</span>
              </ButtonLink>
            }
          />
        ))}
      </ul>
    </Card>
  );
}

/** Jobs they wrote to and have prepared nothing for: the likeliest next interviews. */
export function PitchedJobs({ pitches, logos }: { pitches: PitchSummary[]; logos?: CompanyLogos }) {
  return (
    <Card data-testid="prep-pitched">
      <CardHeader title="Jobs you pitched for" subtitle="Be ready before they call." />
      <ul className={styles.jobs} aria-label="Jobs you pitched for">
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
