import type { Metadata } from 'next';
import { createPanelCodeAction, removePanelBrowserAction } from '@/app/actions/panel';
import { Card, CardBody, CardHeader, Frame, Icon, PageHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { networkStyles as styles } from '@/modules/network/components';
import { PairingCode, RemoveBrowserButton } from '@/modules/notetaker/components';
import { formatDay, formatDayTime } from '@/modules/outreach/format';
import { listPanelBrowsers } from '@/modules/panel';

export const metadata: Metadata = {
  title: 'Side panel for LinkedIn',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function SidePanelPage() {
  const user = await requirePageUser('candidate');
  const browsers = await listPanelBrowsers(user.id);
  return (
    <div className={styles.cardStack}>
      <PageHeader
        back={{ href: '/network', label: 'Network' }}
        title="Side panel for LinkedIn"
        subtitle="Rolish beside a LinkedIn profile, in Chrome on a computer."
      />
      <Frame
        kind="rail"
        right={
          <>
            <Card>
              <CardHeader title="Connected browsers" />
              <CardBody>
                {browsers.length === 0 ? (
                  <p className={styles.small}>
                    None yet. A browser appears here once it has used a code.
                  </p>
                ) : (
                  <ul className={styles.browsers} aria-label="Connected browsers">
                    {browsers.map((browser) => (
                      <li key={browser.id} data-testid="browser-row">
                        <div>
                          <strong>{browser.deviceLabel}</strong>
                          <p className={styles.small}>
                            Connected {formatDay(browser.pairedAt)} ·{' '}
                            {browser.lastUsedAt
                              ? `last used ${formatDayTime(browser.lastUsedAt)}`
                              : 'not used yet'}{' '}
                            · works until {formatDay(browser.expiresAt)}
                          </p>
                        </div>
                        <RemoveBrowserButton
                          browserId={browser.id}
                          action={removePanelBrowserAction}
                          effect="open your network beside LinkedIn"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="What it does" />
              <CardBody>
                <ul className={styles.promises}>
                  <li>
                    <Icon name="check" size="sm" />
                    <span>
                      It works only when you click its icon. It then takes one thing: the address of
                      the page you are on, and sends it to Rolish only if it is a LinkedIn profile.
                    </span>
                  </li>
                  <li>
                    <Icon name="check" size="sm" />
                    <span>
                      It does not read or change LinkedIn’s pages. You type the name and the
                      company; only you can see what you save.
                    </span>
                  </li>
                  <li>
                    <Icon name="check" size="sm" />
                    <span>
                      It writes a message for you to copy. You paste it and send it yourself.
                    </span>
                  </li>
                </ul>
              </CardBody>
            </Card>
          </>
        }
      >
        <Card>
          <CardBody>
            <ol className={styles.steps}>
              <li>
                <div>
                  <h2>Add it to Chrome</h2>
                  <p>
                    It is not in the Chrome Web Store yet, so for now it is added by hand from the
                    Rolish project folder.
                  </p>
                  <ol>
                    <li>
                      Open <code>chrome://extensions</code> and turn on “Developer mode”.
                    </li>
                    <li>
                      Press “Load unpacked” and choose the <code>extension/dist-panel</code> folder.
                    </li>
                    <li>Pin the Rolish icon to the toolbar, then click it. It asks for a code.</li>
                  </ol>
                </div>
              </li>
              <li>
                <div>
                  <h2>Type this code into it</h2>
                  <PairingCode
                    newestBrowserId={browsers[0]?.id ?? 0}
                    action={createPanelCodeAction}
                  />
                </div>
              </li>
            </ol>
          </CardBody>
        </Card>
      </Frame>
    </div>
  );
}
