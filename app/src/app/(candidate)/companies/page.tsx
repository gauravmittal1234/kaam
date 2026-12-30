import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Popover, Stack, Tucked } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { GRACE_DAYS, PEOPLE_NEEDED, rateText } from '@/modules/answers';
import { getCompanyLogos } from '@/modules/companies';
import { answersFast, listCompanies } from '@/modules/company-pages';
import { Directory, type DirectoryGroup } from '@/modules/company-pages/components/Directory';
import { getFollowEmail, getViewer } from '@/modules/job-search';
import { FollowEmailButton, JobsHead } from '@/modules/job-search/components';
import { jobStyles } from '@/modules/matching/components';
import { getNetworkOverview } from '@/modules/network';

export const metadata: Metadata = { title: 'Companies' };
export const dynamic = 'force-dynamic';

const GROUPS = ['all', 'fits', 'following', 'hiring', 'known', 'fast'];

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const raw = await searchParams;
  const [viewer, network, email] = await Promise.all([
    getViewer(user.id),
    getNetworkOverview(user.id),
    getFollowEmail(user.id),
  ]);
  const companies = await listCompanies(viewer);
  const logos = await getCompanyLogos(companies.map((company) => company.id));
  const known = new Map(
    network.companies.flatMap(({ rolishCompanyId, count }) =>
      rolishCompanyId === null ? [] : [[rolishCompanyId, count] as const],
    ),
  );
  const group = typeof raw.group === 'string' && GROUPS.includes(raw.group) ? raw.group : 'all';
  const isScored = viewer.scores.size > 0;
  return (
    <Stack>
      <JobsHead
        current="companies"
        actions={
          viewer.followed.size > 0 ? (
            <Tucked label="Emails about companies you follow" icon="bell">
              <FollowEmailButton value={email} count={viewer.followed.size} />
            </Tucked>
          ) : null
        }
      />
      {companies.length === 0 ? (
        <p>
          No company has been read yet. <Link href="/matches/write">Write to one you like</Link>.
        </p>
      ) : (
        <Directory
          isScored={isScored}
          start={{
            q: typeof raw.q === 'string' ? raw.q.slice(0, 80) : '',
            group: (group === 'fits' && !isScored ? 'all' : group) as DirectoryGroup,
          }}
          companies={companies.map(({ rate, ...company }) => ({
            ...company,
            logo: logos.get(company.id) ?? null,
            answers: rate && rateText(rate),
            isFast: answersFast(rate),
            known: known.get(company.id) ?? 0,
          }))}
        />
      )}
      <div className={jobStyles.foot}>
        <Popover label="Which companies are here">
          Companies whose public job board Rolish reads, and those that hire on Rolish, once we have
          looked at each. How a company answers is shown when at least {PEOPLE_NEEDED} people wrote
          to it through Rolish {GRACE_DAYS} days ago or earlier. Who you know is seen by you alone.
        </Popover>
        <ButtonLink href="/matches/write" variant="ghost" size="sm">
          Not here? Write to any company
        </ButtonLink>
      </div>
    </Stack>
  );
}
