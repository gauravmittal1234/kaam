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
  maxOutputTokens?: number;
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
}

export interface LlmTranscript {
  text: string;
  segments: { startSeconds: number; endSeconds: number; speaker?: string; text: string }[];
}

export interface LlmPort {
  generateText(request: LlmTextRequest): Promise<string>;
  generateStructured<T>(request: LlmStructuredRequest<T>): Promise<T>;
  readPdf<T>(request: LlmPdfRequest<T>): Promise<T>;
  transcribeAudio(request: LlmAudioRequest): Promise<LlmTranscript>;
}
