import type { Metadata } from 'next';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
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
  ExportGuide,
  FileNote,
  networkStyles as styles,
  Promises,
  UploadForm,
  UploadResultProvider,
} from '@/modules/network/components';

export const metadata: Metadata = { title: 'Network', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Companies shown above the list. The rest are in the list's own filter. */
const HIRING_SHOWN = 4;

const SidePanelCard = () => (
  <Card>
    <CardHeader title="Beside LinkedIn" />
    <CardBody className={styles.cardStack}>
      <p>
        A side panel for Chrome. On someone’s LinkedIn profile, click the Rolish icon to add them,
        see your matches at their company and copy a message.
      </p>
      <div>
        <ButtonLink href="/network/side-panel" size="sm">
          Set it up
        </ButtonLink>
      </div>
    </CardBody>
  </Card>
);

/** Connections at companies with an open job that fits the candidate, best job first. */
async function knownWhereHiring(userId: number, withPeople: Set<number>) {
  if (withPeople.size === 0) return [];
  const byCompany = new Map<number, { roleId: number; title: string }[]>();
  for (const role of await listMatchedRoles(userId)) {
    if (!withPeople.has(role.companyId)) continue;
    byCompany.set(role.companyId, [...(byCompany.get(role.companyId) ?? []), role]);
  }
  return Promise.all(
    [...byCompany].slice(0, HIRING_SHOWN).map(async ([companyId, roles]) => ({
      companyId,
      roles,
      known: await listConnectionsAtCompany(userId, companyId),
    })),
  );
}

function names(people: { name: string }[], total: number): string {
  const shown = people.slice(0, 2).map((person) => person.name);
  const rest = total - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(' and ');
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
    return (
      <UploadResultProvider>
        <Stack>
          <PageHeader
            title="Network"
            subtitle="Bring your LinkedIn connections and see who you already know at the companies you are pitching."
          />
          {tabs}
          <Frame
            kind="rail"
            right={
              <>
                <Card>
                  <CardHeader title="Your connections stay yours" />
                  <CardBody>
                    <Promises />
                  </CardBody>
                </Card>
                <SidePanelCard />
              </>
            }
          >
            <Card>
              <CardHeader title="Add your connections" />
              <CardBody className={styles.cardStack}>
                <ExportGuide>
                  <UploadForm hasConnections={false} />
                </ExportGuide>
                <FileNote />
              </CardBody>
            </Card>
          </Frame>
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
        />
        {tabs}
        <Frame
          kind="rail"
          right={
            <>
              <Card>
                <CardHeader title="Your file" />
                <CardBody className={styles.cardStack}>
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
                </CardBody>
              </Card>
              {isAiSortingOn() && unsorted > 0 ? (
                <Card>
                  <CardHeader title="Kinds of role" />
                  <CardBody className={styles.cardStack}>
                    <p>
                      {unsorted.toLocaleString('en-IN')}{' '}
                      {unsorted === 1 ? 'person has' : 'people have'} no kind of role yet. The AI
                      can sort the ones with a job title. It is sent the job titles only: no names,
                      profile addresses or companies.
                    </p>
                    <AiSortButton />
                  </CardBody>
                </Card>
              ) : null}
              <SidePanelCard />
              <Card>
                <CardHeader title="Your connections stay yours" />
                <CardBody className={styles.cardStack}>
                  <Promises />
                  <DeleteAllConnections total={overview.total} />
                </CardBody>
              </Card>
            </>
          }
        >
          {hiring.length > 0 ? (
            <Card data-testid="known-hiring">
              <CardHeader title="People you know at companies hiring" />
              <ul className={styles.hiring}>
                {hiring.map(({ companyId: id, roles, known }) => (
                  <li key={id}>
                    <CompanyMark name={known.companyName ?? ''} />
                    <div>
                      <h3>{known.companyName}</h3>
                      <p>You know {names(known.people, known.total)}</p>
                      <p className={styles.small}>
                        {roles[0]!.title}
                        {roles.length > 1 ? ` and ${roles.length - 1} more that fit you` : ''}
                      </p>
                    </div>
                    <ButtonLink
                      href={`/matches/${roles[0]!.roleId}`}
                      size="sm"
                      aria-label={`See the job: ${roles[0]!.title}, ${known.companyName}`}
                    >
                      See the job
                    </ButtonLink>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Everyone you know" />
            {overview.withoutCompany > 0 ? (
              <p className={styles.notice} data-testid="company-missing">
                <Icon name="info" size="sm" />
                <span>
                  {namesOnly
                    ? 'Your file does not say where these people work: LinkedIn left that out from 20 December 2026. '
                    : `${overview.withoutCompany.toLocaleString('en-IN')} ${overview.withoutCompany === 1 ? 'person has' : 'people have'} no company. `}
                  Rolish does not guess. Use Edit on one person, or Select several to set one
                  company for many.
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
        </Frame>
      </Stack>
    </UploadResultProvider>
  );
}
