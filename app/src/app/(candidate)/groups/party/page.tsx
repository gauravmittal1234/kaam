import type { Metadata } from 'next';
import { Card, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { PARTY_MAX_MEMBERS } from '@/modules/groups';
import { PartySketch, partyStyles as styles, StartParty } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Start a friends group',
  robots: { index: false, follow: false },
};

export default async function NewPartyPage() {
  await requirePageUser('candidate');
  return (
    <Stack>
      <PageHeader back={{ href: '/groups', label: 'Groups' }} title="Start a friends group" />
      <Card className={styles.begin}>
        <div className={styles.beginMain}>
          <ul>
            <li>
              <Icon name="people" />
              You and up to {PARTY_MAX_MEMBERS - 1} friends. They join with a link you send.
            </li>
            <li>
              <Icon name="lock" />
              Your weekly number stays hidden until you turn it on.
            </li>
            <li>
              <Icon name="eye" />
              Friends read a page of yours only when you share it.
            </li>
          </ul>
          <StartParty />
        </div>
        <PartySketch />
      </Card>
    </Stack>
  );
}
