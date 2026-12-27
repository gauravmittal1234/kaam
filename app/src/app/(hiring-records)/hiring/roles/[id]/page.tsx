import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCompanyRole, listRoleApplications, requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold, RoleDetailView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function HiringRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, isOnHold } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Role" />;
  const roleId = idOf((await params).id);
  // Only the caller's own company's role is ever loaded. Another company's is the same as none.
  const role = roleId ? await getCompanyRole(actor, roleId) : null;
  const applications = role ? await listRoleApplications(actor, role.roleId) : null;
  if (!role || !applications) notFound();
  return <RoleDetailView role={role} applications={applications} />;
}
