import { describe, expect, it } from 'vitest';
import {
  chunkHeadersSchema,
  chunkPath,
  createSessionRequestSchema,
  errorResponseSchema,
  idempotencyKey,
  LIMITS,
  NOTICE_TEXT,
  pairRequestSchema,
  PATHS,
  type CreateSessionRequest,
} from '../src/contract';

const HASH = 'a'.repeat(64);

function validSession(over: Partial<CreateSessionRequest> = {}): CreateSessionRequest {
  return {
    clientSessionId: '0b0e6d0e-7c1e-4a53-9a55-0d4a3d0c9f11',
    interviewId: 'int_101',
    mode: 'everyone',
    tracks: ['tab', 'mic'],
    consent: {
      noticeMode: 'told_participants',
      confirmedAt: '2026-12-26T10:00:00.000Z',
      noticeVersion: 1,
      noticeTextSha256: HASH,
      noticeCopied: true,
      micOnlyBasis: null,
    },
    employerCheck: { result: 'no_known_rule', overrideConfirmedAt: null },
    platform: 'meet',
    mimeType: 'audio/webm;codecs=opus',
    chunkSeconds: 30,
    extensionVersion: '0.1.0',
    startedAt: '2026-12-26T10:00:01.000Z',
    ...over,
  };
}

describe('contract: notice', () => {
  it('carries the agreed line for the meeting chat', () => {
    expect(NOTICE_TEXT).toBe(
      "I'm using a notetaker to help me remember this conversation — tell me if you'd rather I didn't.",
    );
  });
});

describe('contract: pairing', () => {
  it('accepts an eight-character code and a device label', () => {
    expect(
      pairRequestSchema.safeParse({ code: 'K7M2QX9P', deviceLabel: 'Chrome on Mac' }).success,
    ).toBe(true);
  });
  it.each(['', 'k7m2qx9p', 'K7M2QX9', 'K7M2QX9PP', 'K7M2QX0O', '12345678 '])(
    'refuses the code %j',
    (code) => {
      expect(pairRequestSchema.safeParse({ code, deviceLabel: 'x' }).success).toBe(false);
    },
  );
});

describe('contract: create session', () => {
  it('accepts a session where the others were told', () => {
    expect(createSessionRequestSchema.safeParse(validSession()).success).toBe(true);
  });

  it('needs to know what "my voice only" rests on, and only there', () => {
    const mic = validSession({ mode: 'mic_only', tracks: ['mic'] });
    mic.consent.noticeMode = 'mic_only';
    expect(createSessionRequestSchema.safeParse(mic).success).toBe(false);
    mic.consent.micOnlyBasis = 'told_participants';
    expect(createSessionRequestSchema.safeParse(mic).success).toBe(true);
    const all = validSession();
    all.consent.micOnlyBasis = 'headphones';
    expect(createSessionRequestSchema.safeParse(all).success).toBe(false);
  });

  it('accepts a microphone-only session', () => {
    const s = validSession({ mode: 'mic_only', tracks: ['mic'] });
    s.consent.noticeMode = 'mic_only';
    s.consent.micOnlyBasis = 'headphones';
    expect(createSessionRequestSchema.safeParse(s).success).toBe(true);
  });

  it('refuses a session with no consent record', () => {
    const { consent: _consent, ...rest } = validSession();
    expect(createSessionRequestSchema.safeParse(rest).success).toBe(false);
  });

  it('refuses tab audio when the consent says microphone only', () => {
    const s = validSession();
    s.consent.noticeMode = 'mic_only';
    expect(createSessionRequestSchema.safeParse(s).success).toBe(false);
  });

  it('refuses a microphone-only session that lists the tab track', () => {
    const s = validSession({ mode: 'mic_only', tracks: ['tab', 'mic'] });
    s.consent.noticeMode = 'mic_only';
    expect(createSessionRequestSchema.safeParse(s).success).toBe(false);
  });

  it('refuses an everyone session without the tab track', () => {
    expect(createSessionRequestSchema.safeParse(validSession({ tracks: ['mic'] })).success).toBe(
      false,
    );
  });

  it('refuses a forbidding employer without the override', () => {
    const s = validSession({ employerCheck: { result: 'forbids', overrideConfirmedAt: null } });
    expect(createSessionRequestSchema.safeParse(s).success).toBe(false);
  });

  it('accepts a forbidding employer with the override time', () => {
    const s = validSession({
      employerCheck: { result: 'forbids', overrideConfirmedAt: '2026-12-26T09:59:00.000Z' },
    });
    expect(createSessionRequestSchema.safeParse(s).success).toBe(true);
  });

  it('refuses a malformed notice hash', () => {
    const s = validSession();
    s.consent.noticeTextSha256 = 'xyz';
    expect(createSessionRequestSchema.safeParse(s).success).toBe(false);
  });

  it('allows an unlinked interview', () => {
    expect(createSessionRequestSchema.safeParse(validSession({ interviewId: null })).success).toBe(
      true,
    );
  });
});

describe('contract: chunks', () => {
  it('builds a stable idempotency key from session, track and number', () => {
    expect(idempotencyKey('ses_1', 'mic', 4)).toBe('ses_1:mic:4');
  });

  it('builds the chunk path without any personal data', () => {
    expect(chunkPath('ses_1', 'tab', 0)).toBe(`${PATHS.sessions}/ses_1/chunks/tab/0`);
  });

  it('parses chunk headers into numbers', () => {
    const parsed = chunkHeadersSchema.parse({
      'idempotency-key': 'ses_1:mic:4',
      'content-type': 'audio/webm;codecs=opus',
      'x-chunk-start-ms': '120000',
      'x-chunk-duration-ms': '30000',
      'x-chunk-sha256': HASH,
    });
    expect(parsed['x-chunk-start-ms']).toBe(120000);
  });

  it('refuses a chunk longer than the limit allows', () => {
    const r = chunkHeadersSchema.safeParse({
      'idempotency-key': 'ses_1:mic:4',
      'content-type': 'audio/webm;codecs=opus',
      'x-chunk-start-ms': '0',
      'x-chunk-duration-ms': String(LIMITS.maxChunkDurationMs + 1),
      'x-chunk-sha256': HASH,
    });
    expect(r.success).toBe(false);
  });

  it('refuses a content type that is not audio', () => {
    const r = chunkHeadersSchema.safeParse({
      'idempotency-key': 'ses_1:mic:4',
      'content-type': 'text/html',
      'x-chunk-start-ms': '0',
      'x-chunk-duration-ms': '1000',
      'x-chunk-sha256': HASH,
    });
    expect(r.success).toBe(false);
  });
});

describe('contract: errors', () => {
  it('accepts a known error code and refuses an unknown one', () => {
    expect(
      errorResponseSchema.safeParse({ error: { code: 'unauthorised', message: 'm' } }).success,
    ).toBe(true);
    expect(
      errorResponseSchema.safeParse({ error: { code: 'whatever', message: 'm' } }).success,
    ).toBe(false);
  });
});
