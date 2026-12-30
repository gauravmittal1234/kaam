'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { recording } from '../../recording/controller';
import { BrokenNote, NoticeLine } from './LiveView';
import { clockOf, useRecording } from './use-recording';
import styles from './record.module.css';

/**
 * The sign that a recording is on, with pause and finish, on every candidate page. It is also
 * what keeps a recording alive between pages, and finds one that a closed tab left behind.
 */
export function RecordingBar({ person }: { person: number }) {
  const now = useRecording();
  const path = usePathname();
  const [isSure, setSure] = useState(false);
  useEffect(() => recording().open(person), [person]);
  const isSentPage = now.phase === 'sent' && path === `/notetaker/${now.notesId}`;
  useEffect(() => {
    if (isSentPage) recording().settle();
  }, [isSentPage]);
  if (path === '/notetaker/record') return null;
  if (now.phase === 'none') {
    return now.broken ? (
      <aside className={styles.bar} aria-label="Recording that broke off">
        <BrokenNote now={now} />
      </aside>
    ) : null;
  }
  if (now.phase === 'starting') return null;
  const isOn = now.phase === 'recording';
  const isLive = isOn || now.phase === 'paused';
  return (
    <aside className={styles.bar} aria-label="Recording" data-testid="recording-bar">
      <div className={styles.barRow}>
        <Link href="/notetaker/record" className={styles.barWhat}>
          <i className={styles.dot} data-on={isOn || undefined} aria-hidden="true" />
          <span>
            <b>
              {isOn
                ? 'Recording'
                : now.phase === 'paused'
                  ? 'Paused'
                  : now.phase === 'sent'
                    ? 'Being written down'
                    : 'Sending the recording'}
            </b>
            <span>{now.title}</span>
          </span>
        </Link>
        {isLive ? <span className={styles.barClock}>{clockOf(now.ms)}</span> : null}
        {isLive && !isSure ? (
          <span className={styles.barDo}>
            {isOn ? (
              <button type="button" onClick={() => void recording().pause()}>
                Pause
              </button>
            ) : (
              <button
                type="button"
                disabled={now.notice === 'sharing_ended' || now.notice === 'mic_ended'}
                onClick={() => void recording().resume()}
              >
                Go on
              </button>
            )}
            <button type="button" data-stop onClick={() => setSure(true)}>
              Finish
            </button>
          </span>
        ) : null}
        {isLive && isSure ? (
          <span className={styles.barDo}>
            <button
              type="button"
              data-stop
              onClick={() => {
                setSure(false);
                void recording().stop();
              }}
            >
              Yes, finish
            </button>
            <button type="button" onClick={() => setSure(false)}>
              No
            </button>
          </span>
        ) : null}
        {now.phase === 'ending' ? (
          <span className={styles.barClock}>Keep this page open</span>
        ) : null}
        {now.phase === 'sent' && now.notesId ? (
          <span className={styles.barDo}>
            <Link href={`/notetaker/${now.notesId}`}>Open</Link>
            <button type="button" onClick={() => recording().settle()}>
              Close
            </button>
          </span>
        ) : null}
      </div>
      <NoticeLine now={now} />
    </aside>
  );
}
