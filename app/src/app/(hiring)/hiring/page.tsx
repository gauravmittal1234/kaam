import type { Metadata } from 'next';
import { getHiringAccount, getHiringHome, getHiringPageActor } from '@/modules/hiring';
import { HiringHomeView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Hiring' };
export const dynamic = 'force-dynamic';

export default async function HiringHomePage() {
  const { user, actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Hiring" />;
  // A hiring member only ever sees their own company.
  const [account, home] = await Promise.all([getHiringAccount(user), getHiringHome(actor)]);
  return <HiringHomeView companyName={account.company?.name ?? 'Hiring'} home={home} />;
}
