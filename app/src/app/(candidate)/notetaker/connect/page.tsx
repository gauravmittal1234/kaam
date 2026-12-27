import type { Metadata } from 'next';
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn, listBrowsers, NOTETAKER_OFF } from '@/modules/notetaker';
import {
  HowItWorks,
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
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title="Connect a browser"
        subtitle="For interviews that run in Chrome or Edge on a computer."
      />
      <Frame kind="rail" right={<HowItWorks />}>
        {isOn ? (
          <Card>
            <CardHeader title="1. Add the extension" />
            <CardBody className={styles.about}>
              <p className={styles.notice}>
                <Icon name="info" size="sm" />
                <span>
                  It is not in the Chrome Web Store yet, so for now it is added by hand from the
                  Rolish project folder. If you do not have that folder, you cannot add it yet.
                </span>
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
            </CardBody>
          </Card>
        ) : (
          <Card>
            <EmptyState title="Interview notes are switched off" icon="mic">
              {NOTETAKER_OFF}
            </EmptyState>
          </Card>
        )}
        {isOn ? (
          <Card>
            <CardHeader title="2. Type this code into it" />
            <CardBody>
              <PairingCode newestBrowserId={browsers[0]?.id ?? 0} />
            </CardBody>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Connected browsers" />
          {browsers.length === 0 ? (
            <CardBody>
              <p className={styles.small}>None yet.</p>
            </CardBody>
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
      </Frame>
    </Stack>
  );
}
