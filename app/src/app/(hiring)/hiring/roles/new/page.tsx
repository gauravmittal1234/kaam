import type { Metadata } from 'next';
import { getHiringPageActor } from '@/modules/hiring';
import { RoleFormView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Post a role' };
export const dynamic = 'force-dynamic';

export default async function NewRolePage() {
  const { actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Post a role" />;
  return <RoleFormView />;
}
