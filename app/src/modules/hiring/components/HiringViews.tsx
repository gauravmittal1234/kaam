import type { ReactNode } from 'react';
import { ButtonLink, Card, EmptyState, Frame, Icon, PageHeader, Stack } from '@/components/ui';
import { PAY_PERIODS_FOR, type PostedPayPeriod } from '@/lib/engagement';
import { shownName } from '@/lib/shown-name';
import { roleDraftName, valuesFromListed } from '../role-draft';
import type { CompanyRoleDetail } from '../roles';
import { IN_REVIEW } from '../types';
import styles from './company.module.css';
import { RoleForm } from './RoleForm';

/** Shown on every hiring screen with company data while Rolish has the company on hold. */
export function CompanyOnHold({ title, isDeclined }: { title: string; isDeclined: boolean }) {
  return (
    <Frame kind="single">
      <PageHeader title={title} />
      <Card data-testid="company-on-hold">
        <EmptyState
          title={isDeclined ? 'We did not accept your company' : 'Your company is on hold'}
          tall
          icon="shield"
          action={<ButtonLink href="/hiring/verify">Open the Company page</ButtonLink>}
        >
          {isDeclined
            ? 'Rolish looked at your company and did not accept it. You cannot see applications, write to candidates or post roles, and your open roles are closed. If you work somewhere else, leave this company on the Company page and check your address there.'
            : 'Rolish is checking your company’s details. For now you cannot see applications, write to candidates or post roles. Nothing has been deleted.'}
        </EmptyState>
      </Card>
    </Frame>
  );
}

export function RoleFormView({
  role,
  from,
  person,
  company,
  logo,
  isFirst = false,
  isListingAsked = false,
  left,
  usedUp,
}: {
  role?: CompanyRoleDetail;
  /** A new one starts filled in with this one, from the company's own job board. */
  from?: CompanyRoleDetail;
  /** Who is posting: a new role is kept for them in this browser until it is posted. */
  person?: number;
  /** Whose role it is, and whether Rolish has reviewed them. */
  company: { name: string; isReviewed: boolean };
  logo?: string | null;
  /** Nobody at the company has posted here yet. */
  isFirst?: boolean;
  /** Jobs have public pages, so it is asked whether this one may. */
  isListingAsked?: boolean;
  /** Said above the form when no new role is left this month. The form can still be filled in. */
  usedUp?: ReactNode;
  /** How many more roles can be posted, where that is counted. */
  left?: ReactNode;
}) {
  const posted = role?.posted;
  return (
    <Stack>
      <PageHeader
        back={
          role
            ? { href: `/hiring/roles/${role.roleId}`, label: role.title }
            : { href: '/hiring/roles', label: 'Roles' }
        }
        title={role ? 'Edit role' : 'Post a role'}
        subtitle={
          role
            ? 'Candidates see the change at once.'
            : from
              ? 'Filled in from your job board. Check it, add what is missing, then post it.'
              : isFirst
                ? `Your work email is checked. This is the first role ${shownName(company.name)} posts here.`
                : 'Candidates it fits see it in their jobs, marked as posted on Rolish.'
        }
      />
      {!role && !company.isReviewed ? (
        <p className={styles.notice}>
          <Icon name="clock" size="sm" />
          <span>
            You can post now. {IN_REVIEW.title}. {IN_REVIEW.text}
          </span>
        </p>
      ) : null}
      {usedUp ?? left}
      <RoleForm
        company={company}
        logo={logo}
        isListingAsked={isListingAsked}
        roleId={role?.roleId}
        draft={person && !role ? { person, name: roleDraftName(from?.roleId) } : undefined}
        initial={
          role && posted
            ? {
                title: role.title,
                workMode: posted.workMode,
                location: posted.location,
                morePlaces: role.places.filter((place) => place !== posted.location),
                description: posted.description,
                skills: posted.skills,
                experienceMinYears: posted.experienceMinYears,
                experienceMaxYears: posted.experienceMaxYears,
                // A role posted before this was asked: full time by the year, as the form then said.
                engagement: role.engagement ?? 'full_time',
                contractMonths: role.contractMonths,
                payPeriod: (role.pay?.interval ??
                  PAY_PERIODS_FOR[role.engagement ?? 'full_time'][0]) as PostedPayPeriod,
                payCurrency: role.pay?.currency,
                payMinInr: role.pay?.min ?? null,
                payMaxInr: role.pay?.max ?? null,
                applyMethod: posted.applyMethod,
                applyLink: posted.applyLink,
                mayBeListed: posted.mayBeListed,
                questions: posted.questions,
              }
            : from
              ? valuesFromListed(from)
              : undefined
        }
      />
    </Stack>
  );
}
