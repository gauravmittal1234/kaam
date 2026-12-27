import type { Metadata } from 'next';
import { getHiringPageActor, listArrivals, listCompanyRoles } from '@/modules/hiring';
import { CompanyOnHold, RolesView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Roles' };
export const dynamic = 'force-dynamic';

export default async function HiringRolesPage() {
  const { actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Roles" />;
  if (isOnHold) return <CompanyOnHold title="Roles" isDeclined={isDeclined} />;
  const now = new Date();
  const [roles, arrivals] = await Promise.all([
    listCompanyRoles(actor),
    listArrivals(actor, { now }),
  ]);
  return <RolesView roles={roles} arrivals={arrivals} now={now} />;
}
