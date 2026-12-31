import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getConfig } from '@/lib/config';
import { getCompanyLogos } from '@/modules/companies';
import { getCompanyRole, getHiringAccount, requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold, RoleFormView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Edit role' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { user, actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Edit role" isDeclined={isDeclined} />;
  const roleId = idOf((await params).id);
  const role = roleId ? await getCompanyRole(actor, roleId) : null;
  // A role read from a job board cannot be edited: same answer as none.
  if (!role || !role.posted) notFound();
  // A closed one is reopened first. That button is on its page.
  if (!role.isOpen) redirect(`/hiring/roles/${role.roleId}`);
  const [account, logos] = await Promise.all([
    getHiringAccount(user),
    getCompanyLogos([actor.companyId]),
  ]);
  return (
    <RoleFormView
      role={role}
      person={user.id}
      company={account.company ?? { name: 'Your company', isReviewed: false }}
      logo={logos.get(actor.companyId)}
      isListingAsked={getConfig().areJobPagesOn}
    />
  );
}
