import type { ReactNode } from 'react';
import { ButtonLink, Card, Icon } from '@/components/ui';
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

/**
 * The page of an extension that is not in the store: it says so, points to what works today,
 * and then serves the people who were given the files.
 */
export function TesterSetUp({
  storeUrl = null,
  limit,
  instead,
  add,
  use,
  code,
  children,
}: {
  /** Where anybody can add it. Null while it is handed out as files. */
  storeUrl?: string | null;
  /** What the one in the store does not do yet. */
  limit?: string;
  /** What somebody without the files can do now. */
  instead?: ReactNode;
  /** How to add it by hand. */
  add?: ReactNode;
  /** What to do with the code. */
  use: string;
  code: ReactNode;
  /** What it does, in pictures. */
  children: ReactNode;
}) {
  return (
    <>
      {storeUrl ? null : (
        <div className={styles.notYet}>
          <Icon name="lock" />
          <p>
            <strong>For testers only.</strong> It is not in the Chrome Web Store yet.
          </p>
          {instead}
        </div>
      )}
      <Card>
        <ol className={styles.setUpSteps}>
          <li>
            <h2>Add it to Chrome</h2>
            {storeUrl ? (
              <>
                <p>On a computer. It is free. {limit}</p>
                <ButtonLink href={storeUrl} variant="primary" target="_blank" rel="noreferrer">
                  Add to Chrome
                  <Icon name="external" size="sm" />
                </ButtonLink>
              </>
            ) : (
              <>
                <p>On a computer, from the files we gave you.</p>
                <details className={styles.testers}>
                  <summary>
                    Show me how
                    <Icon name="down" size="sm" />
                  </summary>
                  {add}
                </details>
              </>
            )}
          </li>
          <li>
            <h2>Get a code</h2>
            <p>It works once, for ten minutes, for one browser.</p>
            {code}
          </li>
          <li>
            <h2>Paste it in</h2>
            <p>{use}</p>
          </li>
        </ol>
      </Card>
      {children}
    </>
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
    <Card className={styles.browsers}>
      <h2>Connected browsers</h2>
      {browsers.length === 0 ? <p className={styles.noBrowser}>None yet.</p> : null}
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
    </Card>
  );
}
