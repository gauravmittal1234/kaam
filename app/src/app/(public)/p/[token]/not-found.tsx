import Link from 'next/link';
import { getConfig } from '@/lib/config';
import styles from './page.module.css';

/** For whoever a pitch was sent to. The same for a page that is off and one that never was. */
export default function PitchPageNotFound() {
  const { appName } = getConfig();
  return (
    <main id="main" className={`${styles.page} ${styles.gone}`}>
      <div className={styles.in}>
        {/* The sheet that is no longer here. */}
        <svg viewBox="0 0 320 180" aria-hidden="true">
          <path
            className={styles.sheet}
            d="M96 14h100l44 44v108H96zM196 14v44h44M124 86h88M124 108h88M124 130h54"
          />
          <path
            className={styles.bird}
            d="M262 36c18-16 38-10 42 8l12 6-13 4c-5 20-29 25-47 11l-20 6z"
          />
          <circle cx="296" cy="42" r="2.5" />
        </svg>
        <h1>This case study is not available</h1>
        <p className={styles.reply}>
          Its author may have taken it down. Reply to the message this link came in and ask.
        </p>
        <Link className={styles.go} href="/" prefetch={false}>
          Go to {appName}
        </Link>
      </div>
    </main>
  );
}
