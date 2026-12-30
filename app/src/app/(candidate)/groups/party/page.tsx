import type { Metadata } from 'next';
import { PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { StartParty } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Start a friends group',
  robots: { index: false, follow: false },
};

export default async function NewPartyPage() {
  await requirePageUser('candidate');
  return (
    <Stack className={phone.tall}>
      <PageHeader back={{ href: '/groups', label: 'Groups' }} title="Start a friends group" />
      <StartParty />
    </Stack>
  );
}
