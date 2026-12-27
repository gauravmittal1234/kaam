import type { Metadata } from 'next';
import { createPanelCodeAction, removePanelBrowserAction } from '@/app/actions/panel';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  notetakerStyles as styles,
  PairingCode,
  RemoveBrowserButton,
} from '@/modules/notetaker/components';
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
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Side panel for LinkedIn"
          subtitle="Rolish beside a LinkedIn profile, in Chrome on a computer."
          actions={
            <ButtonLink href="/network" size="sm" variant="quiet">
              Network
            </ButtonLink>
          }
        />
        <section className={styles.section}>
          <h3>1. Add it to Chrome</h3>
          <p className={styles.small}>
            It is not in the Chrome Web Store yet, so for now it is added by hand from the Rolish
            project folder.
          </p>
          <ol className={styles.steps}>
            <li>
              Open <code>chrome://extensions</code> and turn on “Developer mode”.
            </li>
            <li>
              Press “Load unpacked” and choose the <code>extension/dist-panel</code> folder.
            </li>
            <li>Pin the Rolish icon to the toolbar, then click it. It asks for a code.</li>
          </ol>
        </section>
        <section className={styles.section}>
          <h3>2. Type this code into it</h3>
          <PairingCode newestBrowserId={browsers[0]?.id ?? 0} action={createPanelCodeAction} />
        </section>
        <section className={styles.section}>
          <h3>What it does</h3>
          <ul className={styles.steps}>
            <li>
              It works only when you click its icon. It then takes one thing: the address of the
              page you are on, and sends it to Rolish only if it is a LinkedIn profile.
            </li>
            <li>
              It does not read or change LinkedIn’s pages. You type the name and the company; only
              you can see what you save.
            </li>
            <li>It writes a message for you to copy. You paste it and send it yourself.</li>
          </ul>
        </section>
      </Card>
      <Card>
        <CardHeader title="Connected browsers" />
        {browsers.length === 0 ? (
          <div className={styles.section}>
            <p className={styles.small}>None yet.</p>
          </div>
        ) : (
          <ul className={styles.list} aria-label="Connected browsers">
            {browsers.map((browser) => (
              <li key={browser.id} data-testid="browser-row">
                <div className={styles.who}>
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
      </Card>
    </div>
  );
}
