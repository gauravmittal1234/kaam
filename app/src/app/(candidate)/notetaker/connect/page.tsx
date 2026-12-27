import type { Metadata } from 'next';
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn, listBrowsers, NOTETAKER_OFF } from '@/modules/notetaker';
import {
  BrowserList,
  ForTesters,
  HaveIt,
  HowItWorks,
  notetakerStyles as styles,
  PairingCode,
  RecorderScenes,
  RemoveBrowserButton,
} from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'The interview recorder',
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
        title="The interview recorder"
        actions={isOn ? <HowItWorks /> : undefined}
      />
      {isOn ? (
        <Card className={styles.soon}>
          <div className={styles.soonTop}>
            <Badge>Not open to everyone yet</Badge>
            <h2>Listen to them, not to your notes</h2>
            <p>
              It is not in the Chrome Web Store yet, so you cannot add it today. Until then, get
              ready for the questions they are likely to ask.
            </p>
            <ButtonLink href="/prep" variant="primary">
              Prepare for an interview
            </ButtonLink>
          </div>
          <RecorderScenes />
        </Card>
      ) : (
        <Card>
          <EmptyState
            title="Interview notes are switched off"
            icon="mic"
            action={<ButtonLink href="/prep">Prepare for an interview</ButtonLink>}
          >
            {NOTETAKER_OFF}
          </EmptyState>
        </Card>
      )}
      {browsers.length > 0 ? (
        <Card className={styles.browsers}>
          <h2>Connected browsers</h2>
          <BrowserList
            browsers={browsers}
            remove={(id) => <RemoveBrowserButton browserId={id} />}
          />
        </Card>
      ) : null}
      {isOn ? (
        <HaveIt title="Were you given the recorder to test?">
          <PairingCode newestBrowserId={browsers[0]?.id ?? 0} />
          <ForTesters>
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
              <li>Pin the Rolish icon to the toolbar, click it, and type in a code from above.</li>
            </ol>
          </ForTesters>
        </HaveIt>
      ) : null}
    </Stack>
  );
}
