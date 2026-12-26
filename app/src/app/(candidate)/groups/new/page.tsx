import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { GROUP_MAX_MEMBERS } from '@/modules/groups';
import { GroupForm, groupStyles as styles } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Create a group',
  robots: { index: false, follow: false },
};

export default async function NewGroupPage() {
  await requirePageUser('candidate');
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Create a group"
          subtitle={`You will be its owner. A group can have up to ${GROUP_MAX_MEMBERS} members and is for text and links only.`}
          actions={
            <ButtonLink href="/groups" variant="quiet" size="sm">
              Back to groups
            </ButtonLink>
          }
        />
        <div className={styles.section}>
          <GroupForm />
        </div>
      </Card>
    </div>
  );
}
