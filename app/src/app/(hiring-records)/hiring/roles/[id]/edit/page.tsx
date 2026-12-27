import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCompanyRole, requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold, RoleFormView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Edit role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Edit role" isDeclined={isDeclined} />;
  const roleId = idOf((await params).id);
  const role = roleId ? await getCompanyRole(actor, roleId) : null;
  // A role read from a job board, and a closed one, cannot be edited: same answer as none.
  if (!role || !role.posted || !role.isOpen) notFound();
  return <RoleFormView role={role} />;
}
