import type { Metadata } from 'next';
import { readApplicantSearch } from '@/lib/auth';
import {
  APPLICATION_STAGES,
  getApplication,
  getHiringAccount,
  getHiringPageActor,
  listApplicants,
  listCompanyRoles,
  narrowingFrom,
  type ApplicationStage,
} from '@/modules/hiring';
import {
  ApplicantsView,
  CompanyOnHold,
  VerifyFirst,
  type ApplicantsPlace,
} from '@/modules/hiring/components';
import { getPitchCameWith } from '@/modules/growth';
import { CameWith } from '@/modules/growth/components';
import { listPlannedForCompany } from '@/modules/interviews';
import { PlannedInterviews } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Applicants' };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function ApplicantsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Applicants" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Applicants" isDeclined={isDeclined} />;
  const query = await searchParams;
  const idOf = (raw: string | undefined) =>
    raw && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
  const rawStage = one(query.stage);
  const place: ApplicantsPlace = {
    roleId: idOf(one(query.role)),
    stage: (APPLICATION_STAGES as readonly string[]).includes(rawStage ?? '')
      ? (rawStage as ApplicationStage)
      : null,
    view: one(query.view) === 'board' ? 'board' : 'list',
    narrowing: narrowingFrom(
      Object.fromEntries(Object.entries(query).map(([name, value]) => [name, one(value)])),
      await readApplicantSearch(),
    ),
  };
  // Only people who applied to the caller's own company, whatever the address says.
  const [account, list, interviews, cameWith] = await Promise.all([
    getHiringAccount(user),
    listApplicants(actor, {
      roleId: place.roleId ?? undefined,
      // The board is every stage.
      stage: place.view === 'list' ? (place.stage ?? undefined) : undefined,
      narrowing: place.narrowing,
      page: idOf(one(query.page)) ?? 1,
    }),
    listPlannedForCompany(actor),
    getPitchCameWith(actor),
  ]);
  const hasRole = list.roles.length > 0 || (await listCompanyRoles(actor)).length > 0;
  const asked = idOf(one(query.open));
  // Somebody who has left this list, by a move to another stage, makes room for the next one.
  const isListed = list.items.some((item) => item.applicationId === asked);
  const openId = isListed ? asked : (list.items[0]?.applicationId ?? null);
  const open = openId && place.view === 'list' ? await getApplication(actor, openId) : null;
  const isReviewed = account.company?.isReviewed ?? false;
  return (
    <ApplicantsView
      top={cameWith ? <CameWith pitch={cameWith} isReviewed={isReviewed} /> : null}
      list={list}
      place={place}
      open={open}
      isOpen={isListed}
      hasRole={hasRole}
      isReviewed={isReviewed}
      interviews={interviews.length > 0 ? <PlannedInterviews interviews={interviews} /> : null}
    />
  );
}
