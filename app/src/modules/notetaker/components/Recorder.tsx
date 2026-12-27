import type { ReactNode } from 'react';
import { Icon } from '@/components/ui';
import { formatDay, formatDayTime } from '@/modules/outreach/format';
import styles from './notetaker.module.css';

/** The three moments of a recorded interview, drawn. The words under each carry the meaning. */
export function RecorderScenes() {
  return (
    <ol className={styles.scenes}>
      <li>
        <div className={styles.scene} aria-hidden="true">
          <div className={styles.call}>
            <i />
            <i />
            <p>I take notes with a recorder. Is that okay with you?</p>
          </div>
        </div>
        <h3>You tell the others</h3>
        <p>It will not start until you have.</p>
      </li>
      <li>
        <div className={styles.scene} aria-hidden="true">
          <div className={styles.popup}>
            <span>
              <b /> Taking notes
            </span>
            <svg viewBox="0 0 120 28" preserveAspectRatio="none">
              <path d="M4 14v0M12 9v10M20 5v18M28 11v6M36 7v14M44 2v24M52 8v12M60 12v4M68 6v16M76 3v22M84 10v8M92 7v14M100 12v4M108 9v10M116 14v0" />
            </svg>
            <em>Stop</em>
          </div>
        </div>
        <h3>You press Start</h3>
        <p>It hears the call in that one tab, until you press Stop.</p>
      </li>
      <li>
        <div className={styles.scene} aria-hidden="true">
          <div className={styles.sheet}>
            <b>What they asked</b>
            <i />
            <i />
            <b>Next steps</b>
            <i />
          </div>
        </div>
        <h3>The notes arrive here</h3>
        <p>The audio is deleted. The words stay, and only you see them.</p>
      </li>
    </ol>
  );
}

/** For someone who has been given the extension: one quiet line with the code. */
export function HaveIt({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.haveIt}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** How to add it by hand. Folded: it is no use to anyone without the files. */
export function ForTesters({ children }: { children: ReactNode }) {
  return (
    <details className={styles.testers}>
      <summary>
        For testers
        <Icon name="down" size="sm" />
      </summary>
      <div>{children}</div>
    </details>
  );
}

/** The browsers that hold a code that was used, each with a way to remove it. */
export function BrowserList({
  browsers,
  remove,
}: {
  browsers: {
    id: number;
    deviceLabel: string;
    pairedAt: Date;
    lastUsedAt: Date | null;
    expiresAt: Date;
  }[];
  remove: (browserId: number) => ReactNode;
}) {
  return (
    <ul className={styles.list} aria-label="Connected browsers">
      {browsers.map((browser) => (
        <li key={browser.id} data-testid="browser-row">
          <span className={styles.noMark} aria-hidden="true">
            <Icon name="plug" />
          </span>
          <div className={styles.who}>
            <strong>{browser.deviceLabel}</strong>
            <p className={styles.small}>
              {browser.lastUsedAt
                ? `Last used ${formatDayTime(browser.lastUsedAt)}`
                : `Connected ${formatDay(browser.pairedAt)}, not used yet`}
              . Works until {formatDay(browser.expiresAt)}.
            </p>
          </div>
          {remove(browser.id)}
        </li>
      ))}
    </ul>
  );
}
