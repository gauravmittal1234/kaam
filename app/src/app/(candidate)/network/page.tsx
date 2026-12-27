import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { NetworkTabs } from '@/modules/insiders/components';
import { getNetworkOverview, isAiSortingOn, listConnections } from '@/modules/network';
import {
  AiSortButton,
  ConnectionsBrowser,
  DeleteAllConnections,
  ExportGuide,
  networkStyles as styles,
  UploadForm,
  UploadResultProvider,
} from '@/modules/network/components';

export const metadata: Metadata = { title: 'Network', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const SidePanelCard = () => (
  <Card>
    <CardHeader
      title="Beside LinkedIn"
      subtitle="A side panel for Chrome. On someone’s LinkedIn profile, click the Rolish icon to add them, see your matches at their company and copy a message."
      actions={
        <ButtonLink href="/network/side-panel" size="sm" variant="quiet">
          Set it up
        </ButtonLink>
      }
    />
  </Card>
);

export default async function NetworkPage({
  searchParams,
}: {
  searchParams: Promise<{ companyId?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const overview = await getNetworkOverview(user.id);

  if (overview.total === 0) {
    return (
      <UploadResultProvider>
        <div className={styles.stack}>
          <NetworkTabs current="/network" />
          <Card>
            <CardHeader
              level={1}
              title="Network"
              subtitle="See who you already know at the companies you are pitching. You bring the file from LinkedIn yourself; Rolish never signs in to LinkedIn."
            />
            <div className={styles.section}>
              <h3>How to get your connections file</h3>
              <ExportGuide />
            </div>
            <div className={styles.section}>
              <UploadForm hasConnections={false} />
            </div>
          </Card>
          <SidePanelCard />
        </div>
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
  const initial = await listConnections(user.id, { companyKey: initialCompany || undefined });
  const namesOnly = overview.lastImport?.format === 'names_only';
  const unsorted = overview.roleGroups.find((row) => row.roleGroup === 'other')?.count ?? 0;

  return (
    <UploadResultProvider>
      <div className={styles.stack}>
        <NetworkTabs current="/network" />
        <Card>
          <CardHeader
            level={1}
            title="Network"
            subtitle="Your LinkedIn connections, from your file and the side panel. Only you can see them."
          />
          <div className={styles.section}>
            <ul className={styles.counts}>
              <li>
                <strong data-testid="network-total">
                  {overview.total.toLocaleString('en-IN')}
                </strong>
                {overview.total === 1 ? 'connection' : 'connections'}
              </li>
              <li>
                <strong>{overview.companies.length.toLocaleString('en-IN')}</strong>
                {overview.companies.length === 1 ? 'company' : 'companies'}
              </li>
              {overview.withoutCompany > 0 ? (
                <li>
                  <strong>{overview.withoutCompany.toLocaleString('en-IN')}</strong>
                  with no company
                </li>
              ) : null}
              {overview.notInLatestExport > 0 ? (
                <li>
                  <strong>{overview.notInLatestExport.toLocaleString('en-IN')}</strong>
                  no longer in your export
                </li>
              ) : null}
            </ul>
            {overview.withoutCompany > 0 ? (
              <p className={styles.notice} data-testid="company-missing">
                <Icon name="info" size="sm" />
                <span>
                  {namesOnly
                    ? 'The file you uploaded does not say where these people work. LinkedIn exports made from 20 December 2026 carry only a name, a profile address and the date you connected. '
                    : 'Some people in your file have no company. '}
                  Rolish does not guess. Set a company yourself: open Edit on one person, or tick
                  several and set it for all of them at once.
                </span>
              </p>
            ) : null}
            {isAiSortingOn() && unsorted > 0 ? (
              <>
                <p className={styles.small}>
                  {unsorted.toLocaleString('en-IN')} {unsorted === 1 ? 'person has' : 'people have'}{' '}
                  no kind of role yet. The AI can sort the ones with a job title. It is sent the job
                  titles only: no names, profile addresses or companies.
                </p>
                <AiSortButton />
              </>
            ) : null}
          </div>
          <ConnectionsBrowser
            key={`${overview.total}:${initialCompany}`}
            initial={initial}
            initialCompany={initialCompany}
            companies={overview.companies.map(({ key, name, count }) => ({ key, name, count }))}
            years={overview.years}
            withoutCompany={overview.withoutCompany}
          />
        </Card>
        <Card>
          <CardHeader title="Your file" subtitle="Upload a newer export, or remove everything." />
          <div className={styles.section}>
            <UploadForm hasConnections />
          </div>
          <div className={styles.section}>
            <h3>How to get the file from LinkedIn</h3>
            <ExportGuide />
          </div>
          <div className={styles.section}>
            <DeleteAllConnections total={overview.total} />
          </div>
        </Card>
        <SidePanelCard />
      </div>
    </UploadResultProvider>
  );
}
