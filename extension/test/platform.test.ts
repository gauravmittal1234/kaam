import { describe, expect, it } from 'vitest';
import { elapsedMs, formatClock, platformOf } from '../src/popup-logic';

describe('which call site a tab is on', () => {
  it.each([
    ['https://meet.google.com/abc-defg-hij', 'meet'],
    ['https://app.zoom.us/wc/123/join', 'zoom'],
    ['https://acme.zoom.us/wc/join/123', 'zoom'],
    ['https://teams.microsoft.com/v2/', 'teams'],
    ['https://teams.live.com/meet/1', 'teams'],
    ['https://example.com/meet.google.com', 'other'],
    ['https://meet.google.com.evil.example/x', 'other'],
    ['chrome://extensions', 'other'],
    [undefined, 'other'],
  ] as const)('%s is %s', (url, expected) => {
    expect(platformOf(url)).toBe(expected);
  });
});

describe('recording clock', () => {
  it('does not count paused time', () => {
    expect(
      elapsedMs(
        { startedAtMs: 1000, pausedAtMs: null, pausedTotalMs: 2000, endedAtMs: null },
        11_000,
      ),
    ).toBe(8000);
    expect(
      elapsedMs({ startedAtMs: 1000, pausedAtMs: 6000, pausedTotalMs: 0, endedAtMs: null }, 99_000),
    ).toBe(5000);
    expect(
      elapsedMs({ startedAtMs: null, pausedAtMs: null, pausedTotalMs: 0, endedAtMs: null }, 5),
    ).toBe(0);
  });
  it('formats minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65_000)).toBe('1:05');
    expect(formatClock(3_725_000)).toBe('1:02:05');
  });
});
