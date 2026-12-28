import type { Metadata } from 'next';
import { getConfig } from '@/lib/config';
import { getOwnRate } from '@/modules/answers';
import { OwnRate } from '@/modules/answers/components';
import { getHiringAccount, getHiringPageActor, listTeam } from '@/modules/hiring';
import { TeamView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Team' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { user, actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Team" />;
  const [account, team, rate] = await Promise.all([
    getHiringAccount(user),
    listTeam(actor),
    getOwnRate(actor.companyId),
  ]);
  const companyName = account.company?.name ?? 'your company';
  return (
    <TeamView
      companyName={companyName}
      domain={account.company?.domain ?? null}
      team={team}
      joinUrl={`${getConfig().appUrl}/sign-in`}
      after={<OwnRate rate={rate} companyName={companyName} />}
    />
  );
}
