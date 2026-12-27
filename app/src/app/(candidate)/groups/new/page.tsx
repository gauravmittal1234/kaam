import type { Metadata } from 'next';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroupProfile, GROUP_TOPICS, type GroupTopic } from '@/modules/groups';
import { StartGroup } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Create a group',
  robots: { index: false, follow: false },
};

export default async function NewGroupPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const raw = (await searchParams).topic;
  const topic = GROUP_TOPICS.find((value): value is GroupTopic => value === raw) ?? null;
  const { displayName } = await getGroupProfile(user.id);
  return (
    <Stack>
      <PageHeader back={{ href: '/groups', label: 'Groups' }} title="Create a group" />
      <StartGroup you={displayName} topic={topic} />
    </Stack>
  );
}
