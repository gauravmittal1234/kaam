import type { Metadata } from 'next';
import { Card, CardHeader, DrawerButton, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { isBookingOn } from '@/modules/insiders';
import { NetworkTabs } from '@/modules/insiders/components';
import { listMatchedRoles } from '@/modules/matching';
import {
  getNetworkOverview,
  isAiSortingOn,
  listConnections,
  listConnectionsAtCompany,
} from '@/modules/network';
import {
  AiSortButton,
  ConnectionsBrowser,
  DeleteAllConnections,
  EmptySeats,
  ExportGuide,
  FileNote,
  FirstStep,
  networkStyles as styles,
  PeopleWhereHiring,
  Promises,
  type Reachable,
  UploadForm,
  UploadResultProvider,
  UploadSummary,
} from '@/modules/network/components';

export const metadata: Metadata = { title: 'Network', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Companies shown above the list. The rest are in the list's own filter. */
const HIRING_SHOWN = 6;
const SEATS_SHOWN = 4;

/** The candidate's matched jobs, one entry a company, best job first. */
async function matchedByCompany(userId: number) {
  const byCompany = new Map<number, Awaited<ReturnType<typeof listMatchedRoles>>>();
  for (const role of await listMatchedRoles(userId)) {
    byCompany.set(role.companyId, [...(byCompany.get(role.companyId) ?? []), role]);
  }
  return byCompany;
}

/** Connections at companies with an open job that fits the candidate. */
async function knownWhereHiring(userId: number, withPeople: Set<number>): Promise<Reachable[]> {
  if (withPeople.size === 0) return [];
  const matched = [...(await matchedByCompany(userId))]
    .filter(([companyId]) => withPeople.has(companyId))
    .slice(0, HIRING_SHOWN);
  const logos = await getCompanyLogos(matched.map(([companyId]) => companyId));
  const all = await Promise.all(
    matched.map(async ([companyId, roles]) => {
      const known = await listConnectionsAtCompany(userId, companyId);
      return {
        companyId,
        companyName: known.companyName ?? '',
        logo: logos.get(companyId) ?? null,
        total: known.total,
        // Someone in hiring knows how to pass a resume on, so they come first.
        people: known.people.toSorted(
          (a, b) =>
            Number(b.roleGroup === 'recruiting') - Number(a.roleGroup === 'recruiting') ||
            Number(b.isInLatestExport) - Number(a.isInLatestExport),
        ),
        role: roles[0]!,
        moreRoles: roles.length - 1,
      };
    }),
  );
  return all.filter((company) => company.people.length > 0);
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
  const [initial, hiring] = await Promise.all([
    listConnections(user.id, { companyKey: initialCompany || undefined }),
    knownWhereHiring(
      user.id,
      new Set(overview.companies.flatMap((company) => company.rolishCompanyId ?? [])),
    ),
  ]);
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
        {hiring.length > 0 ? <PeopleWhereHiring companies={hiring} /> : null}
        <Card>
          <CardHeader title="Everyone you know" />
          {overview.withoutCompany > 0 ? (
            <p className={styles.notice} data-testid="company-missing">
              <Icon name="info" size="sm" />
              <span>
                {namesOnly
                  ? 'Your file does not say where these people work: LinkedIn left that out from 20 December 2026. '
                  : `${overview.withoutCompany.toLocaleString('en-IN')} ${overview.withoutCompany === 1 ? 'person has' : 'people have'} no company. `}
                Set it with Edit, or Select several at once.
              </span>
            </p>
          ) : null}
          <ConnectionsBrowser
            key={`${overview.total}:${initialCompany}`}
            initial={initial}
            initialCompany={initialCompany}
            companies={overview.companies.map(({ key, name, count }) => ({ key, name, count }))}
            years={overview.years}
            withoutCompany={overview.withoutCompany}
          />
        </Card>
      </Stack>
    </UploadResultProvider>
  );
}
