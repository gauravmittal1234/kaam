import { createHash } from 'node:crypto';
import type { ConsentRecord, CreateSessionRequest, Interview, Track } from '../src/contract';
import { NOTICE_TEXT } from '../src/contract';
import type { LocalChunk } from '../src/chunk-store';

/** Fictional companies and people only. */
export const INTERVIEWS: Interview[] = [
  { id: 'int_101', companyName: 'Tamarind Labs', roleTitle: 'Product Manager' },
  { id: 'int_102', companyName: 'Northwind Looms', roleTitle: 'Growth Lead' },
];
export const FORBIDDING_ID = 'int_102';
export const PAIRING_CODE = 'K7M2QX9P';
export const ACCOUNT_LABEL = 'Asha';
/** Somebody else who uses the same browser. */
export const OTHER_CODE = 'P4Q5R6S7';
export const OTHER_LABEL = 'Ravi';

export const NOTICE_SHA = createHash('sha256').update(NOTICE_TEXT, 'utf8').digest('hex');

export function consent(mode: ConsentRecord['noticeMode'] = 'told_participants'): ConsentRecord {
  return {
    noticeMode: mode,
    confirmedAt: '2026-12-26T10:00:00.000Z',
    noticeVersion: 1,
    noticeTextSha256: NOTICE_SHA,
    noticeCopied: true,
    micOnlyBasis: mode === 'mic_only' ? 'headphones' : null,
  };
}

export function sessionRequest(over: Partial<CreateSessionRequest> = {}): CreateSessionRequest {
  return {
    clientSessionId: crypto.randomUUID(),
    interviewId: 'int_101',
    mode: 'everyone',
    tracks: ['tab', 'mic'],
    consent: consent(),
    employerCheck: { result: 'no_known_rule', overrideConfirmedAt: null },
    platform: 'meet',
    mimeType: 'audio/webm;codecs=opus',
    chunkSeconds: 30,
    extensionVersion: '0.1.0',
    startedAt: '2026-12-26T10:00:01.000Z',
    ...over,
  };
}

export function chunk(
  sessionId: string,
  track: Track,
  seq: number,
  text = `${track}-${seq}`,
): LocalChunk {
  const bytes = new TextEncoder().encode(`fake audio ${text}`);
  return {
    sessionId,
    track,
    seq,
    startMs: seq * 30_000,
    durationMs: 30_000,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
}
