import type { Metadata } from 'next';
import { Card, DrawerButton, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { isBookingOn } from '@/modules/insiders';
import { NetworkTabs } from '@/modules/insiders/components';
import { listMatchedRoles } from '@/modules/matching';
import {
  getNetworkOverview,
  isAiSortingOn,
  linkTo,
  listConnections,
  placesOf,
  writeForward,
} from '@/modules/network';
import { getConfirmedProfile } from '@/modules/profile';
import { getRole } from '@/modules/roles';
import {
  AddPerson,
  AiSortButton,
  ConnectionsBrowser,
  DeleteAllConnections,
  ExportGuide,
  FileNote,
  FirstStep,
  type HiringCompany,
  networkStyles as styles,
  type OpenSeat,
  Promises,
  UploadForm,
  UploadResultProvider,
  UploadSummary,
  WordBoard,
} from '@/modules/network/components';

export const metadata: Metadata = { title: 'Network', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Companies shown with their jobs, before everyone else. */
const HIRING_SHOWN = 12;
const JOBS_SHOWN = 2;
const SEATS_SHOWN = 5;
/** Beside people who are there already. */
const SEATS_BESIDE = 3;

/** The candidate's matched jobs, one entry a company, best job first. */
async function matchedByCompany(userId: number) {
  const byCompany = new Map<number, Awaited<ReturnType<typeof listMatchedRoles>>>();
  for (const role of await listMatchedRoles(userId)) {
    byCompany.set(role.companyId, [...(byCompany.get(role.companyId) ?? []), role]);
  }
  return byCompany;
}

/** Companies where the candidate knows someone and an open job fits them, best job first. */
async function hiringWhereKnown(
  userId: number,
  companies: { key: string; rolishCompanyId: number | null }[],
): Promise<HiringCompany[]> {
  const keys = new Map(
    companies.flatMap(({ key, rolishCompanyId }) =>
      rolishCompanyId === null ? [] : [[rolishCompanyId, key] as const],
    ),
  );
  if (keys.size === 0) return [];
  const matched = [...(await matchedByCompany(userId))]
    .filter(([companyId]) => keys.has(companyId))
    .slice(0, HIRING_SHOWN);
  const logos = await getCompanyLogos(matched.map(([companyId]) => companyId));
  return Promise.all(
    matched.map(async ([companyId, roles]) => ({
      companyKey: keys.get(companyId)!,
      companyName: roles[0]!.companyName,
      logo: logos.get(companyId) ?? null,
      jobs: await Promise.all(
        roles.slice(0, JOBS_SHOWN).map(async ({ roleId, title }) => {
          const role = await getRole(roleId, userId);
          return {
            roleId,
            title,
            place: role?.locations[0]?.indiaCity ?? role?.locations[0]?.name ?? null,
            pay: role?.pay ?? null,
          };
        }),
      ),
      moreJobs: Math.max(0, roles.length - JOBS_SHOWN),
      forward: (await writeForward(userId, roles[0]!.roleId)) ?? undefined,
    })),
  );
}

/**
 * Companies with a job that fits where the candidate has nobody yet. Their own employers and
 * colleges come first: somebody from then may still be there.
 */
async function openSeats(
  userId: number,
  places: Parameters<typeof linkTo>[1],
  known: { rolishCompanyId: number | null }[],
  most: number,
): Promise<OpenSeat[]> {
  const taken = new Set(known.map((company) => company.rolishCompanyId));
  const free = [...(await matchedByCompany(userId))]
    .filter(([companyId]) => !taken.has(companyId))
    .map(([companyId, roles]) => ({
      companyId,
      first: roles[0]!,
      link: linkTo(roles[0]!.companyName, places),
    }));
  const chosen = [
    ...free.filter((seat) => seat.link !== null),
    ...free.filter((seat) => seat.link === null),
  ].slice(0, most);
  const logos = await getCompanyLogos(chosen.map((seat) => seat.companyId));
  return chosen.map(({ companyId, first, link }) => ({
    companyName: first.companyName,
    logo: logos.get(companyId) ?? null,
    roleId: first.roleId,
    title: first.title,
    link,
  }));
}

export default async function NetworkPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const [overview, profile] = await Promise.all([
    getNetworkOverview(user.id),
    getConfirmedProfile(user.id),
  ]);
  const places = placesOf(profile);
  const tabs = <NetworkTabs current="/network" isBookingOn={isBookingOn()} />;

  if (overview.total === 0) {
    const seats = await openSeats(user.id, places, [], SEATS_SHOWN);
    return (
      <UploadResultProvider>
        <Stack>
          <PageHeader title="Network" />
          {tabs}
          <WordBoard seats={seats} places={places} />
          <Card className={styles.bring}>
            <h2>Or bring everyone at once</h2>
            <p>LinkedIn gives you a file of your connections. Each job then shows who you know.</p>
            <FirstStep />
          </Card>
          <Card className={styles.guide}>
            <div>
              <h2>Have the file already?</h2>
              <p>
                Bring only <span className={styles.file}>Connections.csv</span>. The rest of the
                archive is private to you.
              </p>
              <details className={styles.how}>
                <summary>
                  What is in it now
                  <Icon name="down" size="sm" />
                </summary>
                <div>
                  <FileNote />
                </div>
              </details>
            </div>
            <UploadForm hasConnections={false} />
          </Card>
          <Promises />
        </Stack>
      </UploadResultProvider>
    );
  }

  // Only a company's id on Rolish may arrive in the address. Names never do.
  const raw = (await searchParams).companyId;
  const companyId = typeof raw === 'string' && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  const initialCompany =
    (companyId &&
      overview.companies.find((company) => company.rolishCompanyId === companyId)?.key) ||
    '';
  const hiring = await hiringWhereKnown(user.id, overview.companies);
  const initial = await listConnections(user.id, {
    companyKey: initialCompany || undefined,
    firstKeys: hiring.map((company) => company.companyKey),
  });
  const seats = await openSeats(user.id, places, overview.companies, SEATS_BESIDE);
  const namesOnly = overview.lastImport?.format === 'names_only';
  const unsorted = overview.roleGroups.find((row) => row.roleGroup === 'other')?.count ?? 0;

  return (
    <UploadResultProvider>
      <Stack>
        <PageHeader
          title="Network"
          subtitle={
            <>
              <span data-testid="network-total">{overview.total.toLocaleString('en-IN')}</span>{' '}
              {overview.total === 1 ? 'connection' : 'connections'}
              {overview.companies.length > 0
                ? ` at ${overview.companies.length.toLocaleString('en-IN')} ${overview.companies.length === 1 ? 'company' : 'companies'}`
                : ''}
              . Only you can see them.
            </>
          }
          actions={
            <>
              <AddPerson
                places={places}
                companies={seats.map((seat) => seat.companyName)}
                size="md"
              />
              <DrawerButton label="Your file and privacy" title="Your file and privacy">
                <div className={styles.fileDrawer}>
                  {overview.notInLatestExport > 0 ? (
                    <p className={styles.small}>
                      {overview.notInLatestExport.toLocaleString('en-IN')}{' '}
                      {overview.notInLatestExport === 1 ? 'person is' : 'people are'} no longer in
                      your export.
                    </p>
                  ) : null}
                  <UploadForm hasConnections />
                  <details className={styles.how}>
                    <summary>
                      How to get the file from LinkedIn
                      <Icon name="down" size="sm" />
                    </summary>
                    <div>
                      <ExportGuide />
                      <FileNote />
                    </div>
                  </details>
                  {isAiSortingOn() && unsorted > 0 ? (
                    <section>
                      <h3>Sort by kind of role</h3>
                      <p className={styles.small}>
                        {unsorted.toLocaleString('en-IN')}{' '}
                        {unsorted === 1 ? 'person has' : 'people have'} none yet. The AI is sent the
                        job titles only: no names, profile addresses or companies.
                      </p>
                      <AiSortButton />
                    </section>
                  ) : null}
                  <Promises />
                  <DeleteAllConnections total={overview.total} />
                </div>
              </DrawerButton>
            </>
          }
        />
        {tabs}
        <UploadSummary />
        <ConnectionsBrowser
          key={`${overview.total}:${initialCompany}`}
          initial={initial}
          initialCompany={initialCompany}
          companies={overview.companies.map(({ key, name, count }) => ({ key, name, count }))}
          years={overview.years}
          withoutCompany={overview.withoutCompany}
          hiring={hiring}
          note={
            overview.withoutCompany > 0 ? (
              <p className={styles.notice} data-testid="company-missing">
                <Icon name="info" size="sm" />
                <span>
                  {namesOnly
                    ? 'Your file does not say where these people work: LinkedIn left that out from 20 December 2026. '
                    : `${overview.withoutCompany.toLocaleString('en-IN')} ${overview.withoutCompany === 1 ? 'person has' : 'people have'} no company. `}
                  Set it with Edit, or Select several at once.
                </span>
              </p>
            ) : null
          }
        />
        {seats.length > 0 ? <WordBoard seats={seats} places={places} isSmall /> : null}
        {overview.lastImport === null ? (
          <Card className={styles.bring}>
            <h2>Bring everyone at once</h2>
            <p>LinkedIn gives you a file of your connections. Each job then shows who you know.</p>
            <FirstStep />
          </Card>
        ) : null}
      </Stack>
    </UploadResultProvider>
  );
}
