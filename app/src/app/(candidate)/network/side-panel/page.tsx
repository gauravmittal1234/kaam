import type { Metadata } from 'next';
import { createPanelCodeAction, removePanelBrowserAction } from '@/app/actions/panel';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import {
  BrowserList,
  PairingCode,
  RemoveBrowserButton,
  TesterSetUp,
} from '@/modules/notetaker/components';
import { listPanelBrowsers, PANEL_STORE_URL } from '@/modules/panel';
import { PanelTour } from '@/modules/panel/components';

export const metadata: Metadata = {
  title: 'Rolish beside any job',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function SidePanelPage() {
  const user = await requirePageUser('candidate');
  const browsers = await listPanelBrowsers(user.id);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/matches', label: 'Jobs' }}
        title="Rolish beside any job"
        subtitle="A side panel for Chrome. Save jobs, hiring posts and hiring managers from the page you are on."
      />
      <TesterSetUp
        storeUrl={PANEL_STORE_URL}
        limit="It saves jobs. Applying comes later, as an update."
        use="Press the Rolish icon beside the address bar, and paste the code there."
        code={<PairingCode newestBrowserId={browsers[0]?.id ?? 0} action={createPanelCodeAction} />}
      >
        <PanelTour isWithLinkedIn={getConfig().doesPanelReadLinkedIn} />
        <BrowserList
          browsers={browsers}
          remove={(id) => (
            <RemoveBrowserButton
              browserId={id}
              action={removePanelBrowserAction}
              effect="save jobs to Rolish"
            />
          )}
        />
      </TesterSetUp>
    </Stack>
  );
}
