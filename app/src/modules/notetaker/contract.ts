/**
 * The contract between the notetaker extension and the Rolish server.
 *
 * This file has no imports other than Zod, so the server phase can copy it as is.
 * Prose, status codes and the server's duties are in API_CONTRACT.md.
 */
import { z } from 'zod';

export const CONTRACT_VERSION = 1;

/** Every endpoint lives under this prefix on the Rolish origin. */
export const API_PREFIX = '/api/notetaker/v1';

export const PATHS = {
  pair: `${API_PREFIX}/pair`,
  revoke: `${API_PREFIX}/token/revoke`,
  interviews: `${API_PREFIX}/interviews`,
  employerCheck: `${API_PREFIX}/employer-check`,
  sessions: `${API_PREFIX}/sessions`,
} as const;

/** Rolish pages the extension links to (it only opens them; it never reads them). */
export const PAGES = {
  /** Shows the signed-in candidate a pairing code. */
  connect: '/notetaker/connect',
  /** Where finished notes appear. */
  notes: '/notetaker',
} as const;

export const TRACKS = ['tab', 'mic'] as const;
/** `tab` is everyone else on the call; `mic` is the candidate. */
export type Track = (typeof TRACKS)[number];

export const LIMITS = {
  /** Target length of one chunk. */
  chunkSeconds: 30,
  /** The server refuses a longer chunk. */
  maxChunkDurationMs: 120_000,
  /** The server refuses a larger chunk (413). 30 s of 32 kbit/s Opus is about 120 kB. */
  maxChunkBytes: 5 * 1024 * 1024,
  /** Four hours at 30 s per chunk. The extension stops by itself at this point. */
  maxChunksPerTrack: 480,
  pairingCodeLength: 8,
  /** A pairing code is single-use and lives this long. */
  pairingCodeTtlSeconds: 600,
  /** Wrong codes allowed per network address in ten minutes before `pairing_locked`. */
  pairingAttempts: 5,
  /** A token lives this long unless revoked. */
  tokenTtlDays: 90,
  maxInterviews: 200,
} as const;

/** The only media type the extension records. */
export const CHUNK_MIME = 'audio/webm;codecs=opus';

/** Bump the version whenever the text changes; the server keeps every version it ever accepted. */
export const NOTICE_VERSION = 1;
export const NOTICE_TEXT =
  "I'm using a notetaker to help me remember this conversation — tell me if you'd rather I didn't.";

const isoTime = z.iso.datetime();
const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
const name = z.string().min(1).max(120);

/* ---------- errors ---------- */

export const ERROR_CODES = [
  'invalid_request', // 400: the body, headers or path failed validation
  'unauthorised', // 401: missing, unknown, expired or revoked token
  'pairing_code_invalid', // 400: wrong, used or expired pairing code
  'pairing_locked', // 429: too many wrong codes
  'rate_limited', // 429
  'not_found', // 404: no such session or interview for this candidate
  'consent_required', // 422: the consent record is missing or its hash is not a known notice
  'employer_forbids', // 409: the employer forbids notetakers and no override was sent
  'chunk_too_large', // 413
  'chunk_conflict', // 409: same idempotency key, different bytes
  'session_closed', // 409: the session is finished or deleted
  'limit_reached', // 409: more chunks than `maxChunksPerTrack`
  'server_error', // 500
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const errorResponseSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string().max(300) }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/* ---------- pairing and token ---------- */

/** Upper-case letters and digits without 0, O, 1, I (easy to misread). */
export const PAIRING_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

export const pairRequestSchema = z.object({
  code: z.string().regex(PAIRING_CODE_PATTERN),
  /** Shown on the Rolish page so the candidate can tell their devices apart. Not personal data. */
  deviceLabel: z.string().min(1).max(60),
});
export type PairRequest = z.infer<typeof pairRequestSchema>;

export const pairResponseSchema = z.object({
  /** Opaque, at least 256 bits of randomness. The server stores only its hash. */
  token: z.string().min(43).max(200),
  tokenId: id,
  expiresAt: isoTime,
  /** What the popup shows after "Connected as". First name only. */
  accountLabel: z.string().min(1).max(80),
  /**
   * The same for every browser the account connects, and says nothing about it. It lets the
   * extension know whose recording a waiting delete belongs to.
   */
  accountId: id,
});
export type PairResponse = z.infer<typeof pairResponseSchema>;

export const revokeResponseSchema = z.object({ revoked: z.literal(true) });

/* ---------- interviews to link ---------- */

export const interviewSchema = z.object({
  id,
  companyName: name,
  roleTitle: name,
});
export type Interview = z.infer<typeof interviewSchema>;

export const interviewsResponseSchema = z.object({
  interviews: z.array(interviewSchema).max(LIMITS.maxInterviews),
});
export type InterviewsResponse = z.infer<typeof interviewsResponseSchema>;

/* ---------- employer check ---------- */

export const employerCheckQuerySchema = z.object({ interviewId: id });

export const employerCheckResponseSchema = z.object({
  policy: z.enum(['forbids', 'no_known_rule']),
  companyName: name,
});
export type EmployerCheckResponse = z.infer<typeof employerCheckResponseSchema>;

/* ---------- sessions ---------- */

export const consentRecordSchema = z.object({
  /** `told_participants`: the candidate ticked "I have told the other participants". */
  noticeMode: z.enum(['told_participants', 'mic_only']),
  /** When the candidate pressed Start with the gate satisfied. */
  confirmedAt: isoTime,
  noticeVersion: z.number().int().positive(),
  /** SHA-256 (hex) of the exact notice text the candidate was shown. */
  noticeTextSha256: sha256Hex,
  /** Whether the candidate pressed "Copy". Information only; not proof it was pasted. */
  noticeCopied: z.boolean(),
  /**
   * Why "my voice only" may start. A microphone near a loudspeaker hears the others too, so the
   * candidate says either that they wear headphones or that the others were told. Null when
   * everyone is recorded: there the others must always have been told.
   */
  micOnlyBasis: z.enum(['headphones', 'told_participants']).nullable(),
});
export type ConsentRecord = z.infer<typeof consentRecordSchema>;

export const employerCheckRecordSchema = z
  .object({
    /** `not_checked`: no interview was linked, or the check could not be made. */
    result: z.enum(['forbids', 'no_known_rule', 'not_checked']),
    /** When the candidate ticked the override. Required when `result` is `forbids`. */
    overrideConfirmedAt: isoTime.nullable(),
  })
  .refine((v) => v.result !== 'forbids' || v.overrideConfirmedAt !== null, {
    message: 'An employer that forbids notetakers needs the override time.',
    path: ['overrideConfirmedAt'],
  });
export type EmployerCheckRecord = z.infer<typeof employerCheckRecordSchema>;

export const PLATFORMS = ['meet', 'zoom', 'teams', 'other'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const createSessionRequestSchema = z
  .object({
    /** Made by the extension. Sending the same one twice returns the same session. */
    clientSessionId: z.uuid(),
    /** An id from `GET /interviews`, or null for "not linked". */
    interviewId: id.nullable(),
    mode: z.enum(['everyone', 'mic_only']),
    tracks: z.array(z.enum(TRACKS)).min(1).max(2),
    consent: consentRecordSchema,
    employerCheck: employerCheckRecordSchema,
    /** Which call site the tab was on. The tab's address itself is never sent. */
    platform: z.enum(PLATFORMS),
    mimeType: z.literal(CHUNK_MIME),
    chunkSeconds: z
      .number()
      .int()
      .min(1)
      .max(LIMITS.maxChunkDurationMs / 1000),
    extensionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    startedAt: isoTime,
  })
  .superRefine((v, ctx) => {
    const tracks = [...v.tracks].sort().join(',');
    if (v.mode === 'mic_only') {
      if (tracks !== 'mic')
        ctx.addIssue({
          code: 'custom',
          path: ['tracks'],
          message: 'Microphone-only sessions carry only the mic track.',
        });
      if (v.consent.noticeMode !== 'mic_only')
        ctx.addIssue({
          code: 'custom',
          path: ['consent', 'noticeMode'],
          message: 'Consent mode must match the session mode.',
        });
      if (v.consent.micOnlyBasis === null)
        ctx.addIssue({
          code: 'custom',
          path: ['consent', 'micOnlyBasis'],
          message: 'Microphone-only needs headphones, or the others told.',
        });
    } else {
      if (tracks !== 'mic,tab')
        ctx.addIssue({
          code: 'custom',
          path: ['tracks'],
          message: 'Everyone sessions carry the tab and mic tracks.',
        });
      if (v.consent.noticeMode !== 'told_participants')
        ctx.addIssue({
          code: 'custom',
          path: ['consent', 'noticeMode'],
          message: 'Tab audio needs the candidate to confirm the others were told.',
        });
      if (v.consent.micOnlyBasis !== null)
        ctx.addIssue({
          code: 'custom',
          path: ['consent', 'micOnlyBasis'],
          message: 'Only microphone-only sessions have a basis of their own.',
        });
    }
  });
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const createSessionResponseSchema = z.object({
  sessionId: id,
  maxChunkBytes: z.number().int().positive(),
  maxChunksPerTrack: z.number().int().positive(),
});
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;

/* ---------- chunks ---------- */

export function idempotencyKey(sessionId: string, track: Track, seq: number): string {
  return `${sessionId}:${track}:${seq}`;
}

export function chunkPath(sessionId: string, track: Track, seq: number): string {
  return `${PATHS.sessions}/${sessionId}/chunks/${track}/${seq}`;
}

export const chunkParamsSchema = z.object({
  sessionId: id,
  track: z.enum(TRACKS),
  seq: z.coerce
    .number()
    .int()
    .min(0)
    .max(LIMITS.maxChunksPerTrack - 1),
});

const headerInt = (max: number, min = 0) =>
  z
    .string()
    .regex(/^\d{1,12}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

/** Header names are lower-case, as the Fetch API reports them. The body is the raw audio. */
export const chunkHeadersSchema = z.object({
  /** Must equal `idempotencyKey(sessionId, track, seq)`. */
  'idempotency-key': z.string().min(5).max(140),
  'content-type': z.string().refine((v) => v.replace(/\s/g, '').toLowerCase() === CHUNK_MIME, {
    message: `Content-Type must be ${CHUNK_MIME}`,
  }),
  /** Milliseconds from the session's `startedAt` to the first sound in this chunk. */
  'x-chunk-start-ms': headerInt(24 * 60 * 60 * 1000),
  'x-chunk-duration-ms': headerInt(LIMITS.maxChunkDurationMs, 1),
  /** SHA-256 (hex) of the body. */
  'x-chunk-sha256': sha256Hex,
});
export type ChunkHeaders = z.infer<typeof chunkHeadersSchema>;

export const chunkResponseSchema = z.object({
  received: z.literal(true),
  /** True when this key and hash had already been stored. */
  duplicate: z.boolean(),
});
export type ChunkResponse = z.infer<typeof chunkResponseSchema>;

/* ---------- finish and delete ---------- */

export const FINISH_REASONS = ['stopped', 'tab_closed', 'interrupted', 'limit'] as const;
export type FinishReason = (typeof FINISH_REASONS)[number];

export const finishRequestSchema = z.object({
  endedAt: isoTime,
  reason: z.enum(FINISH_REASONS),
  tracks: z
    .array(
      z.object({
        track: z.enum(TRACKS),
        /** How many chunks the extension recorded on this track (numbers 0 to chunkCount-1). */
        chunkCount: z.number().int().min(0).max(LIMITS.maxChunksPerTrack),
        /** Numbers the extension knows were never delivered (refused or lost). */
        lostSeqs: z.array(z.number().int().min(0)).max(LIMITS.maxChunksPerTrack),
      }),
    )
    .min(1)
    .max(2),
});
export type FinishRequest = z.infer<typeof finishRequestSchema>;

export const finishResponseSchema = z.object({
  /** `incomplete`: some chunks are missing; the server transcribes what it has. */
  status: z.enum(['processing', 'incomplete']),
  missing: z.array(z.object({ track: z.enum(TRACKS), seq: z.number().int().min(0) })),
});
export type FinishResponse = z.infer<typeof finishResponseSchema>;

export const deleteSessionResponseSchema = z.object({ deleted: z.literal(true) });
