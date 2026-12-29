import type { Metadata } from 'next';
import { getConfig } from '@/lib/config';
import { getHiringAccount, getHiringPageActor, listTeam } from '@/modules/hiring';
import { TeamView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Team' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { user, actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Team" account={await getHiringAccount(user)} />;
  const [account, team] = await Promise.all([getHiringAccount(user), listTeam(actor)]);
  const companyName = account.company?.name ?? 'your company';
  return (
    <TeamView
      companyName={companyName}
      domain={account.company?.domain ?? null}
      team={team}
      joinUrl={`${getConfig().appUrl}/sign-in`}
    />
  );
}
