import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui';
import { getHiringAccount, getHiringPageActor, IN_REVIEW } from '@/modules/hiring';
import { CompanyOnHold, VerifyFirst } from '@/modules/hiring/components';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import {
  countInvitesLeft,
  findPeople,
  listSearchRoles,
  listSentInvitations,
  openPerson,
  peopleFiltersFrom,
} from '@/modules/people';
import { PeopleStart, PeopleView } from '@/modules/people/components';

export const metadata: Metadata = { title: 'Find people' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function FindPeoplePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Find people" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Find people" isDeclined={isDeclined} />;
  const [query, account, roles] = await Promise.all([
    searchParams,
    getHiringAccount(user),
    listSearchRoles(actor),
  ]);
  if (!account.company?.isReviewed) {
    return (
      <PeopleStart
        title={IN_REVIEW.title}
        text="A person at Rolish looks at each company before it can see anybody here. Post a role now, so that you can start as soon as it is done."
        action={
          <ButtonLink href="/hiring/roles/new" variant="primary">
            Post a role
          </ButtonLink>
        }
      />
    );
  }
  // Only the caller's own open roles can be searched for, whatever the address says.
  const role = roles.find(({ roleId }) => String(roleId) === one(query.role)) ?? roles[0];
  if (!role) {
    return (
      <PeopleStart
        title="Start with a role"
        text="We compare people with one of your open roles. Post one, with the skills it needs, and see who fits it."
        action={
          <ButtonLink href="/hiring/roles/new" variant="primary">
            Post a role
          </ButtonLink>
        }
      />
    );
  }
  const [list, left, sent, allowance] = await Promise.all([
    findPeople(actor, role.roleId, query),
    countInvitesLeft(actor),
    listSentInvitations(actor),
    getAllowance({ companyId: actor.companyId }, 'people_invite'),
  ]);
  const asked = one(query.person);
  const isListed = list.people.some(({ key }) => key === asked);
  const openKey = isListed ? asked : list.people[0]?.key;
  // Only somebody the address names counts as looked at. The first of the list is shown from it.
  const open = isListed
    ? await openPerson(actor, role.roleId, asked)
    : (list.people.find(({ key }) => key === openKey) ?? null);
  const here = `/hiring/people?role=${role.roleId}`;
  return (
    <PeopleView
      roles={roles}
      roleId={role.roleId}
      list={list}
      filters={peopleFiltersFrom(query, list.role.skills)}
      open={open}
      isOpen={isListed}
      companyName={account.company.name}
      left={left}
      note={
        allowance.isAllowed ? null : (
          <LimitNote allowance={allowance} owner={{ companyId: actor.companyId }} back={here} />
        )
      }
      passLine={<PassLine allowance={allowance} back={here} />}
      waiting={sent.filter((item) => item.unread > 0).length}
    />
  );
}
