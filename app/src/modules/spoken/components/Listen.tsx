'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui';
import { Bars } from './Bars';
import styles from './tell.module.css';
import type { Recording } from './use-recorder';

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Your own recording, to hear before it goes anywhere. */
export function Listen({ recording }: { recording: Recording }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [isBroken, setBroken] = useState(false);
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => setAt(audio.current?.currentTime ?? 0), 100);
    return () => clearInterval(timer);
  }, [isPlaying]);
  return (
    <div className={styles.player}>
      <audio
        ref={audio}
        src={recording.url}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setAt(0)}
      />
      <button
        type="button"
        className={styles.play}
        aria-label={isPlaying ? 'Pause' : 'Listen to your answer'}
        onClick={() => {
          if (isPlaying) audio.current?.pause();
          else audio.current?.play().catch(() => setBroken(true));
        }}
      >
        {isPlaying ? <span className={styles.pause} /> : <span className={styles.triangle} />}
      </button>
      <Bars levels={recording.levels} played={isPlaying || at > 0 ? at / recording.seconds : 1} />
      <span className={styles.time}>{clock(isPlaying ? at : recording.seconds)}</span>
      {isBroken ? (
        <p role="alert">
          <Icon name="alert" size="sm" /> This browser could not play it back. Record it again, or
          type it.
        </p>
      ) : null}
    </div>
  );
}
