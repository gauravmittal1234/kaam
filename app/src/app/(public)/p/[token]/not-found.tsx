import { Shell } from '@/components/shell/Shell';
import { Brand } from '@/components/shell/TopBar';
import { ButtonLink, StatusPage } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './not-found.module.css';

/** For whoever a pitch was sent to. The same for a page that is off and one that never was. */
export default function PitchPageNotFound() {
  const { appName } = getConfig();
  return (
    <div className={styles.page}>
      <header className={styles.brand}>
        <Brand appName={appName} href="/" />
      </header>
      <Shell narrow>
        <StatusPage
          title="This case study is not available"
          art="nothing"
          action={
            <ButtonLink href="/" variant="outline" prefetch={false}>
              Go to {appName}
            </ButtonLink>
          }
        >
          Its author may have taken it down. Reply to the message this link came in and ask.
        </StatusPage>
      </Shell>
    </div>
  );
}
