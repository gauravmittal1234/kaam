import type { Metadata } from 'next';
import {
  APPLICATION_STAGES,
  getHiringAccount,
  getHiringPageActor,
  listApplicants,
  type ApplicationStage,
} from '@/modules/hiring';
import { ApplicantsView, CompanyOnHold, VerifyFirst } from '@/modules/hiring/components';
import { listUpcomingForCompany } from '@/modules/interviews';
import { UpcomingInterviewsCard } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Applicants' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ApplicantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Applicants" />;
  if (isOnHold) return <CompanyOnHold title="Applicants" isDeclined={isDeclined} />;
  const query = await searchParams;
  const rawRole = one(query.role);
  const rawStage = one(query.stage);
  const roleId = rawRole && /^[1-9]\d{0,8}$/.test(rawRole) ? Number(rawRole) : null;
  const stage = (APPLICATION_STAGES as readonly string[]).includes(rawStage ?? '')
    ? (rawStage as ApplicationStage)
    : null;
  // Only people who applied to the caller's own company, whatever the address says.
  const [account, list, interviews] = await Promise.all([
    getHiringAccount(user),
    listApplicants(actor, { roleId: roleId ?? undefined, stage: stage ?? undefined }),
    listUpcomingForCompany(actor),
  ]);
  return (
    <ApplicantsView
      list={list}
      roleId={roleId}
      stage={stage}
      isReviewed={account.company?.isReviewed ?? false}
      aside={<UpcomingInterviewsCard interviews={interviews} />}
    />
  );
}
