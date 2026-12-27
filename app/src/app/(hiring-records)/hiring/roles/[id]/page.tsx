import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCompanyRole, listApplicants, requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold, RoleDetailView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function HiringRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Role" isDeclined={isDeclined} />;
  const roleId = idOf((await params).id);
  // Only the caller's own company's role is ever loaded. Another company's is the same as none.
  const role = roleId ? await getCompanyRole(actor, roleId) : null;
  if (!role) notFound();
  const { items } = await listApplicants(actor, { roleId: role.roleId });
  return <RoleDetailView role={role} applicants={items} now={new Date()} />;
}
