import type { Metadata } from 'next';
import { getConfig } from '@/lib/config';
import { getCompanyLogos } from '@/modules/companies';
import {
  getHiringAccount,
  getHiringPageActor,
  listRemovedColleagues,
  listTeam,
} from '@/modules/hiring';
import { TeamView, VerifyFirst } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Team' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const { user, actor } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Team" account={await getHiringAccount(user)} />;
  const [account, team, removed] = await Promise.all([
    getHiringAccount(user),
    listTeam(actor),
    listRemovedColleagues(actor),
  ]);
  const id = account.company?.id;
  const logos = await getCompanyLogos(id ? [id] : []);
  const companyName = account.company?.name ?? 'your company';
  return (
    <TeamView
      company={account.company}
      logo={id ? logos.get(id) : null}
      companyName={companyName}
      domain={account.company?.domain ?? null}
      team={team}
      removed={removed}
      joinUrl={`${getConfig().appUrl}/sign-in?as=hiring`}
    />
  );
}
