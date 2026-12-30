import type { Metadata } from 'next';
import {
  ButtonLink,
  Card,
  CompanyMark,
  EmptyState,
  PageHeader,
  RecordList,
  RecordRow,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import { listPages } from '@/modules/fit';

export const metadata: Metadata = { title: 'Pages for a job' };
export const dynamic = 'force-dynamic';

const views = (count: number) =>
  count === 0
    ? 'No views yet'
    : `${count.toLocaleString('en-IN')} ${count === 1 ? 'view' : 'views'}`;

/** Every page they made for one job, the last one worked on first. */
export default async function JobPagesPage() {
  const user = await requirePageUser('candidate');
  const pages = await listPages(user.id);
  return (
    <Stack>
      <PageHeader
        title="Pages for a job"
        subtitle="What one job asks for, beside the work of yours that answers it. Each has its own private link."
        actions={
          pages.length > 0 ? (
            <ButtonLink href="/matches" variant="outline">
              Choose a job
            </ButtonLink>
          ) : null
        }
      />
      <Card>
        {pages.length === 0 ? (
          <EmptyState
            tall
            icon="link"
            title="No pages yet"
            action={
              <ButtonLink href="/matches" variant="primary">
                Choose a job
              </ButtonLink>
            }
          >
            Open a job, then More, then “Your page for this job”. Rolish puts each thing they ask
            for beside your own line that shows it. You check it, publish it and send the link.
          </EmptyState>
        ) : (
          <RecordList label="Your pages">
            {pages.map((page) => (
              <RecordRow
                key={page.id}
                href={`/job-pages/${page.id}`}
                picture={<CompanyMark name={page.companyName} />}
                title={page.roleTitle}
                detail={
                  page.isJobOpen
                    ? page.companyName
                    : `${shownName(page.companyName)}. The job is closed`
                }
                value={page.isLive ? `Live, ${views(page.views).toLowerCase()}` : 'Not public'}
              />
            ))}
          </RecordList>
        )}
      </Card>
    </Stack>
  );
}
