import type { Metadata } from 'next';
import { getHiringPageActor, listCompanyRoles } from '@/modules/hiring';
import { RolesView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Roles' };
export const dynamic = 'force-dynamic';

export default async function HiringRolesPage() {
  const { actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Roles" />;
  return <RolesView roles={await listCompanyRoles(actor)} />;
}
