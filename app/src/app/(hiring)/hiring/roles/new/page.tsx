import type { Metadata } from 'next';
import { getHiringPageActor } from '@/modules/hiring';
import { CompanyOnHold, RoleFormView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Post a role' };
export const dynamic = 'force-dynamic';

export default async function NewRolePage() {
  const { actor, isOnHold } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Post a role" />;
  if (isOnHold) return <CompanyOnHold title="Post a role" />;
  return <RoleFormView />;
}
