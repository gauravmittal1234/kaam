import type { Metadata } from 'next';
import { createPanelCodeAction, removePanelBrowserAction } from '@/app/actions/panel';
import { ButtonLink, Card, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { networkStyles as styles, PanelPicture } from '@/modules/network/components';
import {
  BrowserList,
  notetakerStyles,
  PairingCode,
  RemoveBrowserButton,
  TesterSetUp,
} from '@/modules/notetaker/components';
import { listPanelBrowsers } from '@/modules/panel';

export const metadata: Metadata = {
  title: 'Rolish beside LinkedIn',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function SidePanelPage() {
  const user = await requirePageUser('candidate');
  const browsers = await listPanelBrowsers(user.id);
  return (
    <Stack>
      <PageHeader back={{ href: '/network', label: 'Network' }} title="Rolish beside LinkedIn" />
      <TesterSetUp
        instead={<ButtonLink href="/network">Bring your connections</ButtonLink>}
        use="Click the Rolish icon beside the address bar, and type the code there."
        code={<PairingCode newestBrowserId={browsers[0]?.id ?? 0} action={createPanelCodeAction} />}
        add={
          <ol>
            <li>
              In Chrome, open <code>chrome://extensions</code> and turn on “Developer mode”.
            </li>
            <li>
              Press “Load unpacked” and choose the <code>extension/dist-panel</code> folder.
            </li>
            <li>Pin the Rolish icon to the toolbar.</li>
          </ol>
        }
      >
        <BrowserList
          browsers={browsers}
          remove={(id) => (
            <RemoveBrowserButton
              browserId={id}
              action={removePanelBrowserAction}
              effect="open your network beside LinkedIn"
            />
          )}
        />
        <Card className={styles.hero}>
          <div className={styles.heroMain}>
            <h2>See a profile, save the person, copy a note</h2>
            <ul className={notetakerStyles.promises} aria-label="What it does and does not do">
              <li>
                <Icon name="eye" size="sm" />
                <span>
                  It works only when you click its icon. It takes the page’s address, and sends it
                  to Rolish only if it is a LinkedIn profile.
                </span>
              </li>
              <li>
                <Icon name="lock" size="sm" />
                <span>
                  It does not read or change LinkedIn’s pages. You type the name and the company;
                  only you can see what you save.
                </span>
              </li>
              <li>
                <Icon name="copy" size="sm" />
                <span>It writes a message for you to copy. You paste it and send it yourself.</span>
              </li>
            </ul>
          </div>
          <PanelPicture />
        </Card>
      </TesterSetUp>
    </Stack>
  );
}
