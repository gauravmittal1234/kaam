import type { Metadata } from 'next';
import { Frame, PageHeader, Segmented, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { AddFromMail } from '@/modules/apply/components';
import { AddJob } from '@/modules/reach/components';
import { missingFirst } from '../set-up';

export const metadata: Metadata = { title: 'Add a job' };
export const dynamic = 'force-dynamic';

export default async function AddToReadyPage({ searchParams }: PageProps<'/ready/add'>) {
  const user = await requirePageUser('candidate');
  const isMail = (await searchParams).from === 'email';
  const missing = await missingFirst(user.id);
  return (
    <Stack className={phone.sections}>
      <Frame kind="single">
        <PageHeader
          title="Add a job"
          subtitle="From any job site, a message or an email."
          back={{ href: '/ready', label: 'Ready to apply' }}
        />
        {missing ?? (
          <>
            <Segmented
              label="How to add it"
              isBlock
              current={isMail ? 'email' : 'job'}
              options={[
                { value: 'job', label: 'Link or text', href: '/ready/add' },
                { value: 'email', label: 'Email from a site', href: '/ready/add?from=email' },
              ]}
            />
            {isMail ? <AddFromMail /> : <AddJob base="/ready" />}
          </>
        )}
      </Frame>
    </Stack>
  );
}
