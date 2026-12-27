import type { Metadata } from 'next';
import { Card, CardBody, Frame, PageHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { GROUP_MAX_MEMBERS } from '@/modules/groups';
import { GroupForm } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Create a group',
  robots: { index: false, follow: false },
};

export default async function NewGroupPage() {
  await requirePageUser('candidate');
  return (
    <Frame kind="single">
      <PageHeader
        back={{ href: '/groups', label: 'Groups' }}
        title="Create a group"
        subtitle={`You will be its owner. Up to ${GROUP_MAX_MEMBERS} members, text and links only.`}
      />
      <Card>
        <CardBody>
          <GroupForm />
        </CardBody>
      </Card>
    </Frame>
  );
}
