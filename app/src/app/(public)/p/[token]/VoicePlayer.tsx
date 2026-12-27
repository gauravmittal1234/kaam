'use client';

import { useRef, useState } from 'react';
import styles from './page.module.css';

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The person's own voice, one press away. Nothing is fetched until it is pressed. */
export function VoicePlayer({ src, name }: { src: string; name: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    setFailed(false);
    if (element.paused) element.play().catch(() => setFailed(true));
    else element.pause();
  };
  // A recording made in a browser may not say how long it is until it has been played.
  const readLength = () => {
    const value = audio.current?.duration ?? NaN;
    setLength(Number.isFinite(value) && value > 0 ? value : null);
  };
  return (
    <div className={styles.voice} data-playing={isPlaying || undefined}>
      <button type="button" onClick={toggle} aria-label={isPlaying ? 'Pause' : `Hear ${name}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={isPlaying ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5l12 7-12 7z'} />
        </svg>
      </button>
      <div>
        <p role={hasFailed ? 'alert' : undefined}>
          {hasFailed ? 'It could not be played. Try again.' : `Hear ${name}`}
        </p>
        {length === null ? (
          <span>{at > 0 ? clock(at) : 'A short voice introduction'}</span>
        ) : (
          <label>
            <span className="visually-hidden">Place in the recording</span>
            <input
              type="range"
              min={0}
              max={length}
              step={0.1}
              value={at}
              onChange={(event) => {
                if (audio.current) audio.current.currentTime = Number(event.target.value);
              }}
            />
            <span>
              {clock(at)} / {clock(length)}
            </span>
          </label>
        )}
      </div>
      <audio
        ref={audio}
        preload="none"
        src={src}
        data-testid="public-voice"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={readLength}
        onDurationChange={readLength}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
      />
    </div>
  );
}
