import { describe, expect, it } from 'vitest';
import type { ChunkRow, SegmentRow } from './queries';
import { buildTranscript, cleanSegments, echoIds, formatClock } from './transcript';

const chunk = (over: Partial<ChunkRow>): ChunkRow => ({
  id: 1,
  track: 'mic',
  seq: 0,
  status: 'transcribed',
  failure: null,
  sha256: null,
  byteSize: 1,
  startMs: (over.seq ?? 0) * 30_000,
  durationMs: 30_000,
  storageKey: null,
  attemptCount: 1,
  ...over,
});
const missing = (track: 'tab' | 'mic', seq: number) =>
  chunk({ track, seq, status: 'missing', startMs: null, durationMs: null });
let nextId = 1;
const said = (track: 'tab' | 'mic', startMs: number, text: string, endMs = startMs + 2000) =>
  ({ id: nextId++, track, startMs, endMs, text, isUncertain: false }) satisfies SegmentRow;

describe('cleanSegments', () => {
  it('moves times to the start of the recording and keeps them inside the piece', () => {
    const out = cleanSegments(
      { startMs: 60_000, durationMs: 30_000 },
      {
        text: '',
        segments: [
          { startSeconds: 20, endSeconds: 99, text: 'late' },
          { startSeconds: 1, endSeconds: 0, text: 'one\ntwo\u0000' },
          { startSeconds: 500, endSeconds: 501, text: 'far off' },
          { startSeconds: 2, endSeconds: 3, text: ' \n ' },
        ],
      },
      (segment) => segment.startSeconds < 100,
    );
    expect(out).toEqual([
      { startMs: 61_000, endMs: 61_000, text: 'one two', isUncertain: false },
      { startMs: 80_000, endMs: 90_000, text: 'late', isUncertain: false },
      { startMs: 90_000, endMs: 90_000, text: 'far off', isUncertain: true },
    ]);
  });
});

describe('echoIds', () => {
  it('drops the microphone’s copy of what the others said, and nothing the candidate said', () => {
    const question = said('tab', 10_000, 'Why do you want to leave your current role?', 13_000);
    const echo = said('mic', 10_400, 'why do you want to leave your current role', 13_200);
    const answer = said('mic', 14_000, 'I want to leave my current role to build again.', 17_000);
    const short = said('mic', 11_000, 'Okay, sure.', 12_000);
    const later = said('mic', 60_000, 'Why do you want to leave your current role?', 63_000);
    expect(echoIds([question, echo, answer, short, later])).toEqual([echo.id]);
  });
});

describe('buildTranscript', () => {
  it('puts two tracks in one order, as You and Others, and joins one speaker’s sentences', () => {
    const out = buildTranscript(
      [
        said('mic', 9000, 'I am Asha.'),
        said('tab', 1000, 'Hello.'),
        said('tab', 4000, 'Who are you?'),
        said('mic', 12_000, 'I build things.'),
      ],
      [chunk({ track: 'tab' }), chunk({ track: 'mic' })],
      30,
    );
    expect(
      out.map((entry) => [entry.type, entry.type === 'turn' && entry.speaker, entry.atMs]),
    ).toEqual([
      ['turn', 'Others', 1000],
      ['turn', 'You', 9000],
    ]);
    expect(out[0]).toMatchObject({ text: 'Hello. Who are you?' });
    expect(out[1]).toMatchObject({ text: 'I am Asha. I build things.' });
  });

  it('shows a sentence taken for an echo, marked, so that nothing goes missing unseen', () => {
    const chunks = [chunk({ track: 'tab' }), chunk({ track: 'mic' })];
    const segments = [
      said('tab', 1000, 'Why do you want to leave your current role?', 4000),
      said('mic', 4500, 'Why do I want to leave my current role?', 5000),
      said('mic', 5000, 'why do you want to leave your current role', 7000),
      said('mic', 7100, 'Because I want to build again.', 9000),
    ];
    expect(
      buildTranscript(segments, chunks, 30).map((entry) => entry.type === 'turn' && entry.mark),
    ).toEqual([null, null, 'echo', null]);
  });

  it('never takes uncertain words for an echo, or anything for an echo of them', () => {
    const words = 'Why do you want to leave your current role?';
    const sure = said('mic', 1000, words, 4000);
    const unsure = { ...said('tab', 1000, words, 4000), isUncertain: true };
    expect(echoIds([sure, unsure])).toEqual([]);
    const out = buildTranscript([sure, unsure], [], 30);
    expect(out.map((entry) => entry.type === 'turn' && entry.mark)).toEqual([null, 'uncertain']);
  });

  it('shows a failed piece as a gap on the side it belongs to', () => {
    const out = buildTranscript(
      [said('mic', 1000, 'Before.'), said('mic', 65_000, 'After.')],
      [
        chunk({ seq: 0 }),
        chunk({ seq: 1, status: 'failed', failure: 'unreadable' }),
        chunk({ seq: 2 }),
        chunk({ track: 'tab', seq: 0 }),
        chunk({ track: 'tab', seq: 1 }),
        chunk({ track: 'tab', seq: 2 }),
      ],
      30,
    );
    expect(out.map((entry) => entry.type)).toEqual(['turn', 'gap', 'turn']);
    expect(out[1]).toEqual({
      type: 'gap',
      whose: 'You',
      reason: 'unreadable',
      atMs: 30_000,
      endMs: 60_000,
    });
  });

  it('works out where missing pieces were from their neighbours, and joins them', () => {
    const out = buildTranscript(
      [],
      [
        chunk({ track: 'tab', seq: 0 }),
        missing('tab', 1),
        missing('tab', 2),
        chunk({ track: 'tab', seq: 3, startMs: 100_000 }),
        chunk({ seq: 0 }),
        missing('mic', 1),
        missing('mic', 2),
        chunk({ seq: 3, startMs: 100_000 }),
        missing('mic', 4),
      ],
      30,
    );
    expect(out).toEqual([
      { type: 'gap', whose: 'everyone', reason: 'missing', atMs: 30_000, endMs: 100_000 },
      { type: 'gap', whose: 'You', reason: 'missing', atMs: 130_000, endMs: 160_000 },
    ]);
  });

  it('shows a pause once, and nothing for a normal seam', () => {
    const at = (track: 'tab' | 'mic') => [
      chunk({ track, seq: 0 }),
      chunk({ track, seq: 1, startMs: 30_200 }),
      chunk({ track, seq: 2, startMs: 200_000 }),
    ];
    expect(buildTranscript([], [...at('tab'), ...at('mic')], 30)).toEqual([
      { type: 'gap', whose: 'everyone', reason: 'paused', atMs: 60_200, endMs: 200_000 },
    ]);
  });
});

it('writes times as a clock', () => {
  expect([0, 65_400, 3_725_000].map(formatClock)).toEqual(['0:00', '1:05', '1:02:05']);
});
