import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn, listBrowsers, NOTETAKER_OFF, recorderStoreUrl } from '@/modules/notetaker';
import {
  BrowserList,
  HowItWorks,
  notetakerStyles as styles,
  PairingCode,
  RecorderScenes,
  RemoveBrowserButton,
  TesterSetUp,
} from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'Connect the recorder',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function ConnectPage() {
  const user = await requirePageUser('candidate');
  const browsers = await listBrowsers(user.id);
  const isOn = isNotetakerOn();
  const list = (
    <BrowserList browsers={browsers} remove={(id) => <RemoveBrowserButton browserId={id} />} />
  );
  return (
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title="Connect the recorder"
        actions={isOn ? <HowItWorks /> : undefined}
      />
      {isOn ? (
        <TesterSetUp
          storeUrl={recorderStoreUrl()}
          instead={<ButtonLink href="/prep">Prepare for an interview</ButtonLink>}
          use="Press the Rolish icon beside the address bar, and paste the code there."
          code={<PairingCode newestBrowserId={browsers[0]?.id ?? 0} />}
          add={
            <ol>
              <li>
                In a terminal, in the project’s <code>extension</code> folder, run{' '}
                <code>npm install</code> and then <code>npm run build</code>.
              </li>
              <li>
                In Chrome, open <code>chrome://extensions</code> (in Edge,{' '}
                <code>edge://extensions</code>) and turn on “Developer mode”.
              </li>
              <li>
                Press “Load unpacked” and choose the <code>extension/dist</code> folder.
              </li>
              <li>Pin the Rolish icon to the toolbar.</li>
            </ol>
          }
        >
          {list}
          <Card className={styles.scenesCard}>
            <RecorderScenes />
          </Card>
        </TesterSetUp>
      ) : (
        <>
          <Card>
            <EmptyState
              title="Interview notes are switched off"
              icon="mic"
              action={<ButtonLink href="/prep">Prepare for an interview</ButtonLink>}
            >
              {NOTETAKER_OFF}
            </EmptyState>
          </Card>
          {browsers.length > 0 ? list : null}
        </>
      )}
    </Stack>
  );
}
