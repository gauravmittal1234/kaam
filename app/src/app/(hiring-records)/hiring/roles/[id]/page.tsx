import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getConfig } from '@/lib/config';
import {
  getCompanyRole,
  getHiringAccount,
  getRoleCriteria,
  listApplicants,
  requireVerifiedHiringPage,
} from '@/modules/hiring';
import { CompanyOnHold, RoleDetailView } from '@/modules/hiring/components';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function HiringRolePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ posted?: string | string[] }>;
}) {
  const { user, actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Role" isDeclined={isDeclined} />;
  const roleId = idOf((await params).id);
  // Only the caller's own company's role is ever loaded. Another company's is the same as none.
  const role = roleId ? await getCompanyRole(actor, roleId) : null;
  if (!role) notFound();
  const [{ items }, account, { posted }, lookFor, allowance] = await Promise.all([
    listApplicants(actor, { roleId: role.roleId }),
    getHiringAccount(user),
    searchParams,
    getRoleCriteria(actor, role.roleId),
    getAllowance({ companyId: actor.companyId }, 'scorecard_role'),
  ]);
  const here = `/hiring/roles/${role.roleId}`;
  return (
    <RoleDetailView
      role={role}
      applicants={items}
      now={new Date()}
      isInReview={!account.company?.isReviewed}
      isJustPosted={posted === '1' && role.total === 0}
      lookFor={lookFor}
      scorecardLeft={allowance.isAllowed ? <PassLine allowance={allowance} back={here} /> : null}
      scorecardsUsedUp={
        allowance.isAllowed ? null : (
          <LimitNote allowance={allowance} owner={{ companyId: actor.companyId }} back={here} />
        )
      }
      shareUrl={`${getConfig().appUrl}/matches/${role.roleId}`}
    />
  );
}
