import { z } from 'zod';
import type { LlmTextRequest } from '@/ports/llm';
import { fitReadFrom } from './fit-responder';
import { checkFrom, notesFrom } from './notetaker-responders';
import { doorsShortFrom, practiceReviewFrom } from './practice-responders';

/**
 * Stand-ins for the checking calls of a pitch, for tests and for the fake AI used by
 * the browser tests. They answer from the request itself, sentence by sentence, because
 * which sentences are asked about changes as a candidate edits.
 */

/** An answer worked out from the request. */
export type Responder = (request: LlmTextRequest) => unknown;

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Answers the extraction call the way a careful model would: one entry per sentence, a
 * claim only where `evidence` has a quote for that sentence, and the source chosen by
 * finding the quote in the sources sent. `skip` leaves sentences out of the answer.
 */
export function claimsFrom(
  evidence: Record<string, string>,
  options: { skip?: string[] } = {},
): Responder {
  return (request) => {
    const sections = request.data ?? [];
    const sources = sections.filter((section) => section.label.startsWith('source '));
    const lines = (sections.find((section) => section.label === 'sentences')?.text ?? '').split(
      '\n',
    );
    const sentences = [];
    for (const line of lines) {
      // A resume highlight is given with the job it is listed under; the answer is about the line.
      const match = /^\[(\d+)\] \((\w+)\) (?:\[(?:job: .*?|plan|reading)\] )?(.*)$/.exec(line);
      if (!match) continue;
      const text = match[3] as string;
      if (options.skip?.includes(text)) continue;
      const quote = evidence[text];
      const source = quote
        ? sources.find((section) => fold(section.text).includes(fold(quote)))
        : undefined;
      sentences.push({
        index: Number(match[1]),
        claims: quote
          ? [{ claim: text, sourceId: source?.label.slice('source '.length) ?? '', quote }]
          : [],
      });
    }
    return { sentences };
  };
}

/** Answers the verification call: supported, unless the claim contains one of `reject`. */
export function verdictsFrom(
  reject: string[] | ((claim: string, index: number) => boolean) = [],
): Responder {
  return (request) => {
    const text = request.data?.find((section) => section.label === 'pairs')?.text ?? '';
    const verdicts = [];
    for (const match of text.matchAll(/^\[(\d+)\] Claim: (.*)$/gm)) {
      const claim = match[2] as string;
      const index = Number(match[1]);
      const rejected =
        typeof reject === 'function'
          ? reject(claim, index)
          : reject.some((part) => claim.includes(part));
      verdicts.push({ index, supported: !rejected });
    }
    return { verdicts };
  };
}

/**
 * Answers the screening call (is there a statement of fact in this sentence?) the way a
 * careful reader would for the standard drafts: no, unless the sentence is one of `claims`.
 */
export function screenFrom(options: { claims?: string[] } = {}): Responder {
  return (request) => {
    const text = request.data?.find((section) => section.label === 'sentences')?.text ?? '';
    const verdicts = [];
    for (const match of text.matchAll(/^\[(\d+)\] (?:\[(?:plan|reading)\] )?(.*)$/gm)) {
      verdicts.push({
        index: Number(match[1]),
        hasClaim: options.claims?.includes(match[2] as string) ?? false,
      });
    }
    return { verdicts };
  };
}

const specSchema = z.discriminatedUnion('$responder', [
  z.object({
    $responder: z.literal('pitch.claims'),
    evidence: z.record(z.string(), z.string()),
  }),
  z.object({
    $responder: z.literal('pitch.verify'),
    reject: z.array(z.string()).default([]),
  }),
  z.object({
    $responder: z.literal('pitch.screen'),
    claims: z.array(z.string()).default([]),
  }),
  z.object({ $responder: z.literal('notetaker.summary') }),
  z.object({ $responder: z.literal('notetaker.check') }),
  z.object({ $responder: z.literal('practice.review') }),
  z.object({ $responder: z.literal('doors.shorten') }),
  z.object({ $responder: z.literal('fit.read') }),
]);

/** True for a fixture that names a responder instead of holding a fixed answer. */
export function isResponderSpec(fixture: unknown): boolean {
  return typeof fixture === 'object' && fixture !== null && '$responder' in fixture;
}

/** The responder a fixtures file asks for by name. Throws for one it does not know. */
export function responderFor(fixture: unknown): Responder {
  const spec = specSchema.safeParse(fixture);
  if (!spec.success) {
    throw new Error('FakeLlm: unknown or malformed $responder in the fixtures.');
  }
  if (spec.data.$responder === 'notetaker.summary') return notesFrom;
  if (spec.data.$responder === 'notetaker.check') return checkFrom();
  if (spec.data.$responder === 'doors.shorten') return doorsShortFrom;
  if (spec.data.$responder === 'fit.read') return fitReadFrom;
  if (spec.data.$responder === 'practice.review') return practiceReviewFrom;
  if (spec.data.$responder === 'pitch.claims') return claimsFrom(spec.data.evidence);
  if (spec.data.$responder === 'pitch.screen') return screenFrom({ claims: spec.data.claims });
  return verdictsFrom(spec.data.reject);
}
