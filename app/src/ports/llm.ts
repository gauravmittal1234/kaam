import type { z } from 'zod';

/**
 * Text that came from outside (a resume, a job post, an email reply). Adapters must
 * place it in a clearly delimited data section and never treat it as instructions.
 */
export interface LlmDataSection {
  label: string;
  text: string;
}

export interface LlmTextRequest {
  /** Our own instructions. Never contains outside text. */
  system?: string;
  prompt: string;
  data?: LlmDataSection[];
  /** How long the answer may be. An adapter adds room for thinking if its model needs it. */
  maxOutputTokens?: number;
  /** A short fixed name for this kind of call, e.g. "profile.parse_resume". Used in logs and by the fake. */
  task?: string;
  /** "fast" (default) for routine work, "quality" where a stronger model is worth the cost. */
  quality?: 'fast' | 'quality';
  /** How long one attempt may take, where the adapter's own limit is too short. */
  timeoutMs?: number;
}

export interface LlmStructuredRequest<T> extends LlmTextRequest {
  /** Output is parsed with this schema; a mismatch is an error, never passed on. */
  schema: z.ZodType<T>;
}

export interface LlmPdfRequest<T> extends LlmStructuredRequest<T> {
  pdf: Uint8Array;
}

export interface LlmAudioRequest {
  audio: Uint8Array;
  mimeType: string;
  /** BCP 47 hint, e.g. "en-IN". */
  languageHint?: string;
  /** A short fixed name for this kind of call. Used in logs and by the fake. */
  task?: string;
  /** The whole recording's length and its pauses, so that silence need not be paid for. */
  length?: { seconds: number; quiet: { start: number; end: number }[] };
}

export interface LlmTranscript {
  text: string;
  /** How much sound was sent, when it was less than all of it. */
  sentSeconds?: number;
  segments: { startSeconds: number; endSeconds: number; speaker?: string; text: string }[];
}

/** Several short recordings of one person, heard in one call because each call costs. */
export interface LlmRecordingsRequest {
  /** `name` is our own short name for a recording, never outside text. At most 12. */
  recordings: { name: string; audio: Uint8Array; mimeType: string }[];
  languageHint?: string;
  task?: string;
}

/** What was heard, by the recording's name. One nothing was heard in has no segments. */
export type LlmHeard = Record<string, LlmTranscript>;

export type LlmErrorKind =
  | 'timeout'
  | 'rate_limited'
  | 'unavailable'
  | 'rejected_input'
  | 'not_authorised'
  | 'invalid_output'
  | 'not_supported'
  /** Our own daily limit on what the AI may cost. */
  | 'over_budget';

/**
 * A failed AI call. The message never carries the prompt, the data or the model's
 * output: only what kind of failure it was.
 */
export class LlmError extends Error {
  readonly kind: LlmErrorKind;
  readonly status: number | undefined;

  constructor(kind: LlmErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'LlmError';
    this.kind = kind;
    this.status = status;
  }
}

export interface LlmPort {
  generateText(request: LlmTextRequest): Promise<string>;
  generateStructured<T>(request: LlmStructuredRequest<T>): Promise<T>;
  readPdf<T>(request: LlmPdfRequest<T>): Promise<T>;
  transcribeAudio(request: LlmAudioRequest): Promise<LlmTranscript>;
  transcribeRecordings(request: LlmRecordingsRequest): Promise<LlmHeard>;
}
