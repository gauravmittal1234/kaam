import type { Metadata } from 'next';
import { getCompanyLogos } from '@/modules/companies';
import { getHiringAccount, getHiringPageActor, listCompanyRoles } from '@/modules/hiring';
import { CompanyOnHold, RoleFormView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Post a role' };
export const dynamic = 'force-dynamic';

export default async function NewRolePage() {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Post a role" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Post a role" isDeclined={isDeclined} />;
  const [account, roles, logos] = await Promise.all([
    getHiringAccount(user),
    listCompanyRoles(actor),
    getCompanyLogos([actor.companyId]),
  ]);
  return (
    <RoleFormView
      company={account.company ?? { name: 'Your company', isReviewed: false }}
      logo={logos.get(actor.companyId)}
      isFirst={!roles.some((role) => role.isEditable)}
    />
  );
}
