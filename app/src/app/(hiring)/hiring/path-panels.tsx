import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui';
import type { GuidePath, HiringFacts } from '@/modules/guide';
import {
  ApplicantPicture,
  PathPanel,
  SkipTeamButton,
  TeamPicture,
  WantedPicture,
} from '@/modules/guide/components';

/** The hiring steps, opened: what each is for, and what happens next. */
export function hiringPanels({
  facts,
  name,
  roleHref,
}: {
  facts: HiringFacts;
  name: string;
  roleHref: string;
}): Partial<Record<string, ReactNode>> {
  return {
    role: (
      <PathPanel
        title={facts.foundRoles > 0 ? 'Post your first role here' : 'Who do you need?'}
        actions={
          <ButtonLink href="/hiring/roles/new" variant="primary">
            Post a role
          </ButtonLink>
        }
        picture={<WantedPicture />}
      >
        {facts.foundRoles > 0
          ? `Rolish already lists ${facts.foundRoles === 1 ? 'one open role' : `${facts.foundRoles} open roles`} from your company. Candidates can apply here only to a role you post.`
          : 'Fill in a few gaps and say what the work is. Candidates it fits see it in their jobs.'}
      </PathPanel>
    ),
    applicant: (
      <PathPanel
        note={{ icon: 'clock', text: 'Nothing for you to do' }}
        title={facts.isReviewed ? 'Your role is live' : 'Rolish is checking your company'}
        actions={<ButtonLink href={roleHref}>See your role</ButtonLink>}
        picture={<ApplicantPicture />}
        data-says-review={facts.isReviewed ? undefined : ''}
      >
        {facts.isReviewed
          ? 'Candidates it fits can find it now. We email you when somebody applies.'
          : 'Until then nobody can apply here and no pitches arrive. We email you when it is decided.'}
      </PathPanel>
    ),
    answer: (
      <PathPanel
        title="Answer your first applicant"
        actions={
          <ButtonLink href="/hiring/applicants" variant="primary">
            See who applied
          </ButtonLink>
        }
        picture={<ApplicantPicture />}
      >
        Shortlist them, write to them or pass. You see what they are told first.
      </PathPanel>
    ),
    team: (
      <PathPanel
        title="Bring in a teammate"
        actions={
          <>
            <ButtonLink href="/hiring/team" variant="primary">
              Invite a teammate
            </ButtonLink>
            <SkipTeamButton />
          </>
        }
        picture={<TeamPicture name={name} />}
      >
        They read applicants and post roles with you. This is ticked once they join.
      </PathPanel>
    ),
  };
}

/** Where the path goes next, for when it is a line under the applicants who wait for an answer. */
export function linkOfHiringStep(path: GuidePath): { title: string; href: string } | null {
  return path.openId === 'team' ? { title: 'Bring in a teammate', href: '/hiring/team' } : null;
}
