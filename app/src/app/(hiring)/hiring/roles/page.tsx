import type { Metadata } from 'next';
import { getHiringPageActor, listCompanyRoles } from '@/modules/hiring';
import { CompanyOnHold, RolesView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Roles' };
export const dynamic = 'force-dynamic';

export default async function HiringRolesPage() {
  const { actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Roles" />;
  if (isOnHold) return <CompanyOnHold title="Roles" isDeclined={isDeclined} />;
  return <RolesView roles={await listCompanyRoles(actor)} />;
}
