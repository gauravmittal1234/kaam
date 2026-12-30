'use client';

import { useSyncExternalStore } from 'react';
import type { StartProblem } from '../../recording/engine';
import { nothing, recording, type Snapshot } from '../../recording/controller';

const never = () => () => undefined;
const isBrowser = () => typeof window !== 'undefined';

export const useRecording = (): Snapshot =>
  useSyncExternalStore(
    isBrowser() ? recording().subscribe : never,
    isBrowser() ? recording().get : nothing,
    nothing,
  );

/** True only once the page runs in a browser: what it can do is not known before. */
export const useInBrowser = () =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

export const PROBLEM: Record<StartProblem, string> = {
  mic_refused:
    'Your browser did not allow the microphone. Press the icon left of the address, allow the microphone for Rolish, then start again.',
  mic_missing: 'No microphone was found. Connect one, then start again.',
  mic_busy:
    'Another program is holding your microphone. Close it, or pick another microphone in your browser, then start again.',
  share_cancelled: 'Nothing was shared, so nothing was recorded. Start again and pick the call.',
  share_blocked:
    'Your computer did not allow the sharing. On a Mac, open System Settings, Privacy & Security, Screen & System Audio Recording, allow your browser, and open it again.',
  share_no_sound:
    'You shared a picture without its sound, so nothing was recorded. Start again and turn on the switch for sound at the bottom of the window.',
  unsupported:
    'This browser cannot record sound for Rolish. Use a current Chrome or Edge, or an iPhone with iOS 18.4 or newer.',
};

/** 4:05 or 1:04:05. */
export function clockOf(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const [hours, minutes, rest] = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    String(seconds % 60).padStart(2, '0'),
  ];
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}
