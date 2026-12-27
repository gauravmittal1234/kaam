import type { Metadata } from 'next';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn, listBrowsers, NOTETAKER_OFF } from '@/modules/notetaker';
import {
  notetakerStyles as styles,
  PairingCode,
  RemoveBrowserButton,
} from '@/modules/notetaker/components';
import { formatDay, formatDayTime } from '@/modules/outreach/format';

export const metadata: Metadata = {
  title: 'Connect a browser',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function ConnectPage() {
  const user = await requirePageUser('candidate');
  const browsers = await listBrowsers(user.id);
  const isOn = isNotetakerOn();
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Connect a browser"
          subtitle="For taking notes in interviews that run in Chrome or Edge on a computer."
          actions={
            <ButtonLink href="/notetaker" size="sm" variant="quiet">
              Interview notes
            </ButtonLink>
          }
        />
        {isOn ? (
          <>
            <section className={styles.section}>
              <h3>1. Add the extension</h3>
              <p className={styles.small}>
                It is not in the Chrome Web Store yet, so for now it is added by hand from the
                Rolish project folder. If you do not have that folder, you cannot add it yet.
              </p>
              <ol className={styles.steps}>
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
                <li>Pin the Rolish icon to the toolbar, then click it. It asks for a code.</li>
              </ol>
            </section>
            <section className={styles.section}>
              <h3>2. Type this code into it</h3>
              <PairingCode newestBrowserId={browsers[0]?.id ?? 0} />
            </section>
            <section className={styles.section}>
              <h3>What it does</h3>
              <ul className={styles.steps}>
                <li>
                  It records only after you press Start, and only once you have told the others. If
                  you wear headphones you can choose “My voice only” instead.
                </li>
                <li>
                  The audio is sent to Rolish and written up by Google’s AI. Each piece is deleted
                  from Rolish as soon as its words are saved, and never kept past 72 hours. The
                  notes are made from those words by Claude, Anthropic’s AI.
                </li>
                <li>
                  It hears calls in a browser tab. It cannot hear the Zoom or Teams desktop apps, or
                  a phone.
                </li>
              </ul>
            </section>
          </>
        ) : (
          <div className={styles.section}>
            <p>{NOTETAKER_OFF}</p>
          </div>
        )}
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
                <RemoveBrowserButton browserId={browser.id} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
