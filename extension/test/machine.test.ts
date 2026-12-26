import { describe, expect, it } from 'vitest';
import {
  EVENTS,
  STATES,
  transition,
  type NotetakerEvent,
  type NotetakerState,
} from '../src/machine';

const LEGAL: Record<string, NotetakerState> = {
  'idle:OPEN_CONSENT': 'consent',
  'consent:CANCEL': 'idle',
  'consent:START': 'recording',
  'recording:PAUSE': 'paused',
  'paused:RESUME': 'recording',
  'recording:STOP': 'stopping',
  'paused:STOP': 'stopping',
  'stopping:UPLOADS_DONE': 'uploaded',
  'uploaded:RESET': 'idle',
  'recording:ABORT': 'idle',
  'paused:ABORT': 'idle',
  'stopping:ABORT': 'idle',
};

describe('state machine', () => {
  it('walks the whole happy path', () => {
    const path: NotetakerEvent[] = [
      'OPEN_CONSENT',
      'START',
      'PAUSE',
      'RESUME',
      'STOP',
      'UPLOADS_DONE',
    ];
    let state: NotetakerState = 'idle';
    for (const event of path) {
      const r = transition(state, event);
      expect(r.ok).toBe(true);
      if (r.ok) state = r.state;
    }
    expect(state).toBe('uploaded');
  });

  for (const state of STATES) {
    for (const event of EVENTS) {
      const key = `${state}:${event}`;
      const expected = LEGAL[key];
      if (expected) {
        it(`${state} + ${event} moves to ${expected}`, () => {
          expect(transition(state, event)).toEqual({ ok: true, state: expected });
        });
      } else {
        it(`${state} + ${event} is refused and the state is unchanged`, () => {
          const r = transition(state, event);
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.state).toBe(state);
        });
      }
    }
  }

  it('has no way from idle straight to recording', () => {
    expect(transition('idle', 'START').ok).toBe(false);
  });
});
