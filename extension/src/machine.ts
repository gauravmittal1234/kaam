/** The notetaker's states and the only moves allowed between them. Pure; no browser APIs. */

export const STATES = ['idle', 'consent', 'recording', 'paused', 'stopping', 'uploaded'] as const;
export type NotetakerState = (typeof STATES)[number];

export const EVENTS = [
  'OPEN_CONSENT',
  'CANCEL',
  'START',
  'PAUSE',
  'RESUME',
  'STOP',
  'UPLOADS_DONE',
  'ABORT',
  'RESET',
] as const;
export type NotetakerEvent = (typeof EVENTS)[number];

const TABLE: Record<NotetakerState, Partial<Record<NotetakerEvent, NotetakerState>>> = {
  idle: { OPEN_CONSENT: 'consent' },
  consent: { CANCEL: 'idle', START: 'recording' },
  recording: { PAUSE: 'paused', STOP: 'stopping', ABORT: 'idle' },
  paused: { RESUME: 'recording', STOP: 'stopping', ABORT: 'idle' },
  stopping: { UPLOADS_DONE: 'uploaded', ABORT: 'idle' },
  uploaded: { RESET: 'idle' },
};

export type TransitionResult =
  { ok: true; state: NotetakerState } | { ok: false; state: NotetakerState; error: string };

export function transition(state: NotetakerState, event: NotetakerEvent): TransitionResult {
  const next = TABLE[state][event];
  if (!next) return { ok: false, state, error: `${event} is not allowed while ${state}` };
  return { ok: true, state: next };
}

export function isCapturing(state: NotetakerState): boolean {
  return state === 'recording' || state === 'paused';
}
