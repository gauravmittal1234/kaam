'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { deleteVoiceIntroAction } from '@/app/actions/profile';
import { Button, Icon, useToast } from '@/components/ui';
import { LIMITS } from '../types';
import styles from './profile.module.css';

/** Recording formats in order of preference; the browser picks the first it can make. */
const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

/** The format this browser can record, '' if it cannot record at all, null before we know. */
function detectFormat(): string {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return '';
  }
  return FORMATS.find((format) => MediaRecorder.isTypeSupported(format)) ?? '';
}
const noSubscription = () => () => {};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

type Phase =
  | { name: 'idle' }
  | { name: 'recording'; seconds: number }
  | { name: 'preview'; blob: Blob; url: string; seconds: number }
  | { name: 'confirmDelete' };

export interface VoiceIntroProps {
  /** The saved recording, if there is one. */
  saved: { id: number; durationSeconds: number } | null;
}

/**
 * Record a 20 to 60 second intro in the browser, listen to it, record again, save, delete.
 * The recording is only ever played back to the candidate who made it.
 */
export function VoiceIntro({ saved }: VoiceIntroProps) {
  const router = useRouter();
  const toast = useToast();
  const format = useSyncExternalStore(noSubscription, detectFormat, () => null);
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, startDelete] = useTransition();

  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewUrl = useRef<string | null>(null);

  function release() {
    if (ticker.current) clearInterval(ticker.current);
    ticker.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
  }
  function dropPreview() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
  }
  useEffect(
    () => () => {
      // Leaving the page: stop the microphone and free the preview.
      if (recorder.current?.state === 'recording') {
        recorder.current.ondataavailable = null;
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      release();
      dropPreview();
    },
    [],
  );

  async function start() {
    if (!format) return;
    setError(null);
    dropPreview();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(
        'We could not use your microphone. Allow microphone access for this site in your browser, then try again.',
      );
      return;
    }
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    const active = new MediaRecorder(stream.current, { mimeType: format });
    recorder.current = active;
    active.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    active.onerror = () => {
      release();
      setPhase({ name: 'idle' });
      setError('The recording stopped unexpectedly. Try again.');
    };
    active.onstop = () => {
      const seconds = Math.min((Date.now() - startedAt) / 1000, LIMITS.voiceMaxSeconds);
      release();
      if (seconds < LIMITS.voiceMinSeconds) {
        setPhase({ name: 'idle' });
        setError(
          `That was ${Math.floor(seconds)} seconds. Record at least ${LIMITS.voiceMinSeconds}.`,
        );
        return;
      }
      const blob = new Blob(chunks, { type: active.mimeType || format });
      previewUrl.current = URL.createObjectURL(blob);
      setPhase({ name: 'preview', blob, url: previewUrl.current, seconds });
    };
    active.start(1000);
    setPhase({ name: 'recording', seconds: 0 });
    ticker.current = setInterval(() => {
      const seconds = (Date.now() - startedAt) / 1000;
      if (seconds >= LIMITS.voiceMaxSeconds) {
        if (active.state === 'recording') active.stop();
        return;
      }
      setPhase({ name: 'recording', seconds });
    }, 250);
  }

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  async function save(blob: Blob, seconds: number) {
    setSaving(true);
    setError(null);
    try {
      const body = new FormData();
      body.set('audio', blob, 'intro');
      body.set('durationSeconds', seconds.toFixed(1));
      const response = await fetch('/api/profile/voice-intro', { method: 'POST', body });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(answer?.error ?? 'Saving did not work. Try again.');
        return;
      }
      dropPreview();
      setPhase({ name: 'idle' });
      toast('Voice intro saved.');
      router.refresh();
    } catch {
      setError('Saving did not work. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    startDelete(async () => {
      const result = await deleteVoiceIntroAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPhase({ name: 'idle' });
      toast('Voice intro deleted.');
      router.refresh();
    });
  }

  const problem = error ? (
    <p className={styles.formError} role="alert">
      {error}
    </p>
  ) : null;

  if (phase.name === 'recording') {
    const enough = phase.seconds >= LIMITS.voiceMinSeconds;
    return (
      <div className={styles.voice}>
        <div className={styles.recBar}>
          <span className={styles.recDot} aria-hidden="true" />
          <progress
            max={LIMITS.voiceMaxSeconds}
            value={phase.seconds}
            aria-label="Recording length"
          />
          <span className={styles.recTime} role="timer" aria-label="Recorded so far">
            {clock(phase.seconds)}
          </span>
        </div>
        <p className={styles.small} aria-live="polite">
          {enough
            ? `Recording. Stops by itself at ${LIMITS.voiceMaxSeconds} seconds.`
            : `Recording. Keep going for at least ${LIMITS.voiceMinSeconds} seconds.`}
        </p>
        <div className={styles.actionsRow}>
          <Button variant="primary" onClick={stop}>
            Stop
          </Button>
        </div>
      </div>
    );
  }

  if (phase.name === 'preview') {
    return (
      <div className={styles.voice}>
        <audio controls src={phase.url} aria-label="Your new recording" />
        <p className={styles.small}>
          {Math.round(phase.seconds)} seconds. Listen, then save it or record again.
          {saved ? ' Saving replaces your current intro.' : ''}
        </p>
        {problem}
        <div className={styles.actionsRow}>
          <Button variant="primary" busy={saving} onClick={() => save(phase.blob, phase.seconds)}>
            {saving ? 'Saving' : 'Save intro'}
          </Button>
          <Button variant="quiet" onClick={start} disabled={saving}>
            Record again
          </Button>
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => {
              dropPreview();
              setPhase({ name: 'idle' });
            }}
          >
            Discard
          </Button>
        </div>
      </div>
    );
  }

  const recordButton =
    format === '' ? (
      <p className={styles.small}>
        This browser cannot record audio here. Open Rolish in a current version of Chrome, Safari,
        Firefox or Edge to record.
      </p>
    ) : (
      <Button variant={saved ? 'quiet' : 'primary'} onClick={start} disabled={format === null}>
        <Icon name="mic" size="sm" />
        {saved ? 'Record again' : 'Record intro'}
      </Button>
    );

  if (saved) {
    return (
      <div className={styles.voice}>
        <audio
          controls
          preload="metadata"
          src={`/api/profile/voice-intro/${saved.id}`}
          aria-label="Your voice intro"
        />
        <p className={styles.small}>
          {Math.round(saved.durationSeconds)} seconds. Only you can hear this.
        </p>
        {problem}
        {phase.name === 'confirmDelete' ? (
          <div className={styles.actionsRow} role="group" aria-label="Delete this recording?">
            <span className={styles.small}>Delete this recording? This cannot be undone.</span>
            <Button variant="primary" size="sm" busy={deleting} onClick={remove}>
              Yes, delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={deleting}
              onClick={() => setPhase({ name: 'idle' })}
            >
              Keep it
            </Button>
          </div>
        ) : (
          <div className={styles.actionsRow}>
            {recordButton}
            <Button variant="ghost" onClick={() => setPhase({ name: 'confirmDelete' })}>
              <Icon name="trash" size="sm" />
              Delete
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.voice}>
      <p className={styles.lede}>
        Say who you are and what you want next, in your own voice. {LIMITS.voiceMinSeconds} to{' '}
        {LIMITS.voiceMaxSeconds} seconds. Only you can hear it for now.
      </p>
      {problem}
      <div className={styles.actionsRow}>{recordButton}</div>
    </div>
  );
}
