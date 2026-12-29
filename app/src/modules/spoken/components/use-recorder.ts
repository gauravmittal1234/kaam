'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MAX_SECONDS } from '../questions';

/** Recording formats in order of preference; the browser picks the first it can make. */
const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
/** Clear speech, and five answers in one request. A browser may take no notice of it. */
const BITS_PER_SECOND = 32_000;
const TICK_MS = 100;
/** A microphone that is switched off gives almost exactly nothing; a quiet room gives more. */
const SILENT_BELOW = 0.002;
const MIN_SECONDS = 1;
export const BARS = 44;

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

export interface Recording {
  blob: Blob;
  url: string;
  seconds: number;
  /** How loud it was from start to end, 0 to 1, in `BARS` steps. */
  levels: number[];
}
export type RecordProblem = 'refused' | 'no_microphone' | 'busy' | 'stopped' | 'silent' | 'short';

/** Speech is quiet as a number: a voice at arm's length is about a tenth of the most. */
const shown = (loudness: number) => Math.min(1, Math.sqrt(loudness) * 1.8);

function inSteps(levels: number[]): number[] {
  return Array.from({ length: BARS }, (_, at) => {
    const from = Math.floor((at * levels.length) / BARS);
    const to = Math.max(from + 1, Math.floor(((at + 1) * levels.length) / BARS));
    return Math.max(0, ...levels.slice(from, to));
  });
}

/**
 * One recording at a time, kept in this page. When the microphone is unplugged or a call
 * comes in, what was said so far is kept.
 */
export function useRecorder(
  onDone: (recording: Recording) => void,
  /** Stops by itself here. */
  maxSeconds: number = MAX_SECONDS,
) {
  /** '' : this browser cannot record. null: not known yet. */
  const format = useSyncExternalStore(noSubscription, detectFormat, () => null);
  const [live, setLive] = useState<{ seconds: number; levels: number[] } | null>(null);
  const [isAsking, setAsking] = useState(false);
  const [problem, setProblem] = useState<RecordProblem | null>(null);
  const release = useRef<() => void>(() => undefined);
  const recorder = useRef<MediaRecorder | null>(null);
  const isGone = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
      if (recorder.current) recorder.current.onstop = null;
      release.current();
    };
  }, []);

  async function start() {
    if (!format || isAsking || live) return;
    setProblem(null);
    setAsking(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (isGone.current) return;
      setAsking(false);
      setProblem(
        name === 'NotFoundError'
          ? 'no_microphone'
          : name === 'NotReadableError'
            ? 'busy'
            : 'refused',
      );
      return;
    }
    if (isGone.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    setAsking(false);

    const context = typeof AudioContext === 'undefined' ? null : new AudioContext();
    const analyser = context?.createAnalyser();
    if (context && analyser) context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser?.fftSize ?? 0);
    const levels: number[] = [];
    let loudest = 0;
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    const active = new MediaRecorder(stream, {
      mimeType: format,
      audioBitsPerSecond: BITS_PER_SECOND,
    });
    recorder.current = active;
    const ticker = setInterval(() => {
      const seconds = (Date.now() - startedAt) / 1000;
      if (seconds >= maxSeconds) {
        if (active.state === 'recording') active.stop();
        return;
      }
      if (analyser && context?.state === 'running') {
        analyser.getFloatTimeDomainData(samples);
        const loudness = Math.sqrt(
          samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length,
        );
        loudest = Math.max(loudest, loudness);
        levels.push(shown(loudness));
      }
      setLive({ seconds, levels: levels.slice(-BARS) });
    }, TICK_MS);
    release.current = () => {
      clearInterval(ticker);
      stream.getTracks().forEach((track) => track.stop());
      if (context && context.state !== 'closed') void context.close();
      recorder.current = null;
    };
    active.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    active.onerror = () => setProblem('stopped');
    active.onstop = () => {
      const seconds = Math.min((Date.now() - startedAt) / 1000, maxSeconds);
      release.current();
      setLive(null);
      if (seconds < MIN_SECONDS) return setProblem('short');
      if (levels.length > 0 && loudest < SILENT_BELOW) return setProblem('silent');
      const blob = new Blob(chunks, { type: active.mimeType || format });
      if (blob.size === 0) return setProblem('stopped');
      done.current({ blob, url: URL.createObjectURL(blob), seconds, levels: inSteps(levels) });
    };
    // In pieces, so that a recorder that breaks off has given us what came before.
    active.start(1000);
    setLive({ seconds: 0, levels: [] });
  }

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };
  return { format, live, isAsking, problem, start, stop, clear: () => setProblem(null) };
}
