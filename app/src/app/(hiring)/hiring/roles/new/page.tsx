import type { Metadata } from 'next';
import { getConfig } from '@/lib/config';
import { getCompanyLogos } from '@/modules/companies';
import {
  getCompanyRole,
  getHiringAccount,
  getHiringPageActor,
  listCompanyRoles,
} from '@/modules/hiring';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import { CompanyOnHold, RoleFormView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Post a role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string | string[] | undefined): number | null =>
  typeof raw === 'string' && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;

export default async function NewRolePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Post a role" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Post a role" isDeclined={isDeclined} />;
  const fromId = idOf((await searchParams).from);
  const allowance = await getAllowance({ companyId: actor.companyId }, 'role_post');
  const [account, roles, logos, from] = await Promise.all([
    getHiringAccount(user),
    listCompanyRoles(actor),
    getCompanyLogos([actor.companyId]),
    // Another company's role, or one that is posted here already, is the same as none.
    fromId ? getCompanyRole(actor, fromId) : null,
  ]);
  return (
    <RoleFormView
      company={account.company ?? { name: 'Your company', isReviewed: false }}
      logo={logos.get(actor.companyId)}
      isListingAsked={getConfig().areJobPagesOn}
      person={user.id}
      from={from && !from.isEditable ? from : undefined}
      isFirst={!roles.some((role) => role.isEditable)}
      left={
        allowance.isAllowed ? <PassLine allowance={allowance} back="/hiring/roles/new" /> : null
      }
      usedUp={
        allowance.isAllowed ? null : (
          <LimitNote
            allowance={allowance}
            owner={{ companyId: actor.companyId }}
            back="/hiring/roles/new"
            also="You can write this one now: your draft waits here in this browser until you can post it."
          />
        )
      }
    />
  );
}
