import type { Metadata } from 'next';
import { Card, DrawerButton, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { isBookingOn } from '@/modules/insiders';
import { NetworkTabs } from '@/modules/insiders/components';
import { listMatchedRoles } from '@/modules/matching';
import { getNetworkOverview, isAiSortingOn, listConnections } from '@/modules/network';
import { getRole } from '@/modules/roles';
import {
  AiSortButton,
  ConnectionsBrowser,
  DeleteAllConnections,
  EmptySeats,
  ExportGuide,
  FileNote,
  FirstStep,
  type HiringCompany,
  networkStyles as styles,
  Promises,
  UploadForm,
  UploadResultProvider,
  UploadSummary,
} from '@/modules/network/components';

export const metadata: Metadata = { title: 'Network', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Companies shown with their jobs, before everyone else. */
const HIRING_SHOWN = 12;
const JOBS_SHOWN = 2;
const SEATS_SHOWN = 4;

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
    })),
  );
}

/** Companies that fit, for the picture on the page before there is anyone in it. */
async function emptySeats(userId: number) {
  const matched = [...(await matchedByCompany(userId))].slice(0, SEATS_SHOWN);
  const logos = await getCompanyLogos(matched.map(([companyId]) => companyId));
  return matched.map(([companyId, roles]) => ({
    name: roles[0]!.companyName,
    title: roles[0]!.title,
    logo: logos.get(companyId) ?? null,
  }));
}

export default async function NetworkPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const overview = await getNetworkOverview(user.id);
  const tabs = <NetworkTabs current="/network" isBookingOn={isBookingOn()} />;

  if (overview.total === 0) {
    const seats = await emptySeats(user.id);
    return (
      <UploadResultProvider>
        <Stack>
          <PageHeader title="Network" />
          {tabs}
          <Card className={styles.hero}>
            <div className={styles.heroMain}>
              <h2>
                {seats.length > 0
                  ? 'Do you know someone at one of these?'
                  : 'Who do you know there?'}
              </h2>
              <p>
                Bring your LinkedIn connections, and each job shows the people you can ask. LinkedIn
                gives you the file.
              </p>
              <FirstStep />
            </div>
            {seats.length > 0 ? <EmptySeats companies={seats} /> : null}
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
      </Stack>
    </UploadResultProvider>
  );
}
