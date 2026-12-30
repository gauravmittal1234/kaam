import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getConfig } from '@/lib/config';
import {
  getCompanyRole,
  getHiringAccount,
  getRoleCriteria,
  getSharedRole,
  listApplicants,
  requireVerifiedHiringPage,
} from '@/modules/hiring';
import { getRoleShare, sharePath, shareWords } from '@/modules/growth';
import { ShareRole } from '@/modules/growth/components';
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
  const { appUrl } = getConfig();
  // The same rule as the link itself: only while anybody may read it.
  const shared = role.isEditable && role.isOpen ? await getSharedRole(role.roleId) : null;
  const own = shared ? await getRoleShare(actor, role.roleId) : null;
  const link = own ? `${appUrl}${sharePath(own.code)}` : `${appUrl}/matches/${role.roleId}`;
  const here = `/hiring/roles/${role.roleId}`;
  return (
    <RoleDetailView
      role={role}
      applicants={items}
      now={new Date()}
      isInReview={!account.company?.isReviewed}
      isJustPosted={posted === '1' && role.total === 0}
      lookFor={lookFor}
      shareUrl={link}
      share={
        shared && own ? (
          <ShareRole
            roleId={role.roleId}
            title={shared.title}
            host={new URL(appUrl).host}
            link={link}
            words={shareWords(shared, shared.companyName, link)}
            you={account.displayName ?? 'You'}
            counts={own.counts}
            isOnRolish={shared.isOnRolish}
            startsClosed={role.total > 0 || own.isShared || own.counts.length > 1}
          />
        ) : null
      }
      scorecardLeft={allowance.isAllowed ? <PassLine allowance={allowance} back={here} /> : null}
      scorecardsUsedUp={
        allowance.isAllowed ? null : (
          <LimitNote allowance={allowance} owner={{ companyId: actor.companyId }} back={here} />
        )
      }
    />
  );
}
