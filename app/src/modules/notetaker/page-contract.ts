/**
 * What a Rolish page sends when it records by itself, with no extension. The pieces of sound,
 * their limits and the end of a recording are the extension's contract, unchanged. What differs
 * is what may be recorded: a room with one microphone, or the candidate alone afterwards.
 * Safe to import from client components.
 */
import { z } from 'zod';
import {
  consentRecordSchema,
  createSessionRequestSchema,
  employerCheckRecordSchema,
  LIMITS,
  type CreateSessionRequest,
  type Track,
} from './contract';

export const PAGE_API = '/api/notetaker/page';

/** 'call': two tracks. 'room': one microphone for everybody. 'memo': the candidate, afterwards. */
export const SETTINGS = ['call', 'room', 'memo'] as const;
export type Setting = (typeof SETTINGS)[number];
export const SOURCES = ['extension', 'page', 'file'] as const;
export type Source = (typeof SOURCES)[number];

/** The words a page offers to paste or say. A change needs a new number; the old one stays known. */
export const PAGE_NOTICE_VERSION = 2;
export const PAGE_NOTICE_TEXT =
  'Before we start: I would like to record the sound of this conversation, only to write my own notes. The sound is deleted once it is written down. Is that okay with everyone?';

/** Which tracks a recording has. The server refuses any other. */
export const tracksOf = (session: { mode: string; setting: string }): Track[] =>
  session.mode === 'everyone' && session.setting === 'call' ? ['tab', 'mic'] : ['mic'];

export const pageSessionSchema = z
  .object({
    clientSessionId: z.uuid(),
    source: z.enum(['page', 'file']),
    setting: z.enum(SETTINGS),
    mode: z.enum(['everyone', 'mic_only']),
    interviewId: z
      .string()
      .regex(/^(?:int|booked)_\d{1,10}$/)
      .nullable(),
    platform: createSessionRequestSchema.shape.platform,
    consent: consentRecordSchema,
    employerCheck: employerCheckRecordSchema,
    chunkSeconds: z
      .number()
      .int()
      .min(1)
      .max(LIMITS.maxChunkDurationMs / 1000),
    startedAt: z.iso.datetime(),
  })
  .superRefine((v, ctx) => {
    const { noticeMode, micOnlyBasis } = v.consent;
    const isGood =
      v.mode === 'everyone'
        ? v.setting !== 'memo' && noticeMode === 'told_participants' && micOnlyBasis === null
        : noticeMode === 'mic_only' &&
          (v.setting === 'memo'
            ? micOnlyBasis === null
            : v.setting === 'call' && micOnlyBasis !== null);
    if (!isGood) {
      ctx.addIssue({ code: 'custom', path: ['consent'], message: 'The consent does not fit.' });
    }
  });
export type PageSessionRequest = z.infer<typeof pageSessionSchema>;

/** The page's version, where the extension sends its own. */
const PAGE_VERSION = '1.0.0';

export const asSessionRequest = (page: PageSessionRequest): CreateSessionRequest => ({
  clientSessionId: page.clientSessionId,
  interviewId: page.interviewId,
  mode: page.mode,
  tracks: tracksOf(page),
  consent: page.consent,
  employerCheck: page.employerCheck,
  platform: page.platform,
  mimeType: 'audio/webm;codecs=opus',
  chunkSeconds: page.chunkSeconds,
  extensionVersion: PAGE_VERSION,
  startedAt: page.startedAt,
});

export const MARK_CHARS = 1000;
export const MARKS_PER_SESSION = 300;
export const markSchema = z.object({
  clientMarkId: z.uuid(),
  atMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .nullable(),
  text: z.string().trim().min(1).max(MARK_CHARS),
});
export type MarkInput = z.infer<typeof markSchema>;

/** A file the person made themselves: it is opened whole on their device, so not longer. */
export const FILE_BYTES = 100 * 1024 * 1024;
export const FILE_SECONDS = 90 * 60;
