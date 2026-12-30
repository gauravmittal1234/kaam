import { z } from 'zod';
import { studyDraftSchema, topicsDraftSchema } from '@/modules/study';
import { whyNowSchema } from '../direct';
import { tailoredResumeSchema } from '../resume';

/**
 * What the candidate's own AI hands in: the same documents, in the same shape and lengths as a
 * draft by Rolish, with the quote behind each fact. All of it is untrusted text.
 */

const line = (max: number) => z.string().trim().min(1).max(max);

/** Characters of one paste or one call. A whole draft with its quotes is about 20,000. */
export const MAX_OWN_CHARS = 80_000;
export const MAX_EVIDENCE = 80;
export const MAX_OWN_PAGES = 10;

export const evidenceItemSchema = z.object({
  sentence: line(1200),
  sourceId: line(60),
  quote: line(1000),
});
export type Evidence = z.infer<typeof evidenceItemSchema>;

export const ownPageSchema = z.object({
  /** "web-1": what `sourceId` of the evidence names. */
  id: line(60),
  url: line(500).refine((value) => URL.canParse(value) && new URL(value).protocol === 'https:', {
    message: 'must be a full link that starts with https://',
  }),
  title: line(200),
  quote: line(1000),
});

export const ownDraftSchema = z.object({
  topics: topicsDraftSchema.optional(),
  email: z.object({ subject: line(150), paragraphs: z.array(line(1200)).min(1).max(6) }),
  caseStudy: studyDraftSchema,
  resume: tailoredResumeSchema.extend({
    headline: z.string().max(300).nullable().default(null),
    summary: z.string().max(1200).nullable().default(null),
    experience: z
      .array(
        z.object({
          experienceId: z.number().int(),
          highlights: z.array(z.string().max(600)).max(12).default([]),
        }),
      )
      .max(30)
      .default([]),
    skills: z.array(z.string().max(100)).max(60).default([]),
  }),
  whyNow: whyNowSchema.optional(),
  evidence: z.array(evidenceItemSchema).max(MAX_EVIDENCE).default([]),
  companyFacts: z.array(ownPageSchema).max(MAX_OWN_PAGES).default([]),
});
export type OwnDraft = z.infer<typeof ownDraftSchema>;

export const problemSchema = z.object({
  /** "Email", "Case study", "Resume" or "Shape". */
  where: z.string(),
  /** The sentence as it stands in the draft. Null: about the draft as a whole. */
  sentence: z.string().nullable(),
  reason: z.string(),
  /** The line Rolish holds that comes nearest. */
  nearest: z.object({ sourceId: z.string(), line: z.string() }).nullable(),
});
export type OwnProblem = z.infer<typeof problemSchema>;
export const problemsSchema = z.array(problemSchema).catch([]);

export const fixesSchema = z
  .array(
    z.object({
      old: line(1200),
      /** Empty: take the sentence out. */
      new: z.string().trim().max(1200),
      sourceId: z.string().trim().max(60).optional(),
      quote: z.string().trim().max(1000).optional(),
    }),
  )
  .min(1)
  .max(60);
export type OwnFix = z.infer<typeof fixesSchema>[number];

// ---------------------------------------------------------------------------
// Forgiving what does not matter
// ---------------------------------------------------------------------------

/** The part of a JSON schema that is walked here. */
export interface Shape {
  type?: string;
  properties?: Record<string, Shape>;
  items?: Shape;
  anyOf?: Shape[];
  enum?: unknown[];
}
export const OWN_SHAPE = z.toJSONSchema(ownDraftSchema, { io: 'input' }) as Shape;

/** "Case study", "case_study" and "caseStudy" are one name. */
export const foldKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');
export const realShape = (shape: Shape): Shape =>
  shape.anyOf?.find((one) => one.type !== 'null') ?? shape;
export const isNullable = (shape: Shape) =>
  shape.anyOf?.some((one) => one.type === 'null') ?? false;
export const propertyOf = (shape: Shape, name: string): [string, Shape] | null =>
  Object.entries(shape.properties ?? {}).find(([key]) => foldKey(key) === foldKey(name)) ?? null;

/** Characters that show nothing, or that reorder what is seen. */
const HIDDEN = /[\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u3164\uffa0\ufe00-\ufe0f]/gu;
export const plainText = (text: string) =>
  text
    .replace(HIDDEN, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** No long dashes and no bold marks in what will be read. A quote is left as it was copied. */
const wording = (text: string) =>
  plainText(text)
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\*\*(.+?)\*\*/g, '$1');
const VERBATIM = new Set(['quote', 'url', 'sourceId', 'id']);

/** Names written another way, a number in quotes, one text where a list belongs: put right. */
export function fit(value: unknown, given: Shape, key = ''): unknown {
  const shape = realShape(given);
  if (value === null || value === undefined) return isNullable(given) ? null : undefined;
  if (shape.type === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) return value;
    const out: Record<string, unknown> = {};
    for (const [name, item] of Object.entries(value)) {
      const known = propertyOf(shape, name);
      if (known) out[known[0]] = fit(item, known[1], known[0]);
    }
    return out;
  }
  if (shape.type === 'array') {
    const list = Array.isArray(value) ? value : [value];
    return list.map((item) => fit(item, shape.items ?? {}, key)).filter((item) => item !== '');
  }
  if (shape.type === 'number' || shape.type === 'integer') {
    const digits = typeof value === 'string' ? /-?\d+(\.\d+)?/.exec(value)?.[0] : undefined;
    return digits === undefined ? value : Number(digits);
  }
  if (shape.type === 'boolean')
    return typeof value === 'string' ? /^(true|yes)$/i.test(value.trim()) : value;
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return value;
  if (isNullable(given) && /^(null|none|n\/a|-)?$/i.test(value.trim())) return null;
  if (shape.enum) return value.trim().toLowerCase();
  return VERBATIM.has(key) ? plainText(value) : wording(value);
}

// ---------------------------------------------------------------------------
// Saying what is wrong with the shape
// ---------------------------------------------------------------------------

const wordsOf = (key: string) => key.replace(/([A-Z])/g, ' $1').toLowerCase();

/** "email.paragraphs.1" as a person reads it: "email, paragraphs 2". */
const placeOf = (path: PropertyKey[]): string => {
  let text = '';
  for (const part of path) {
    if (typeof part === 'number') text += ` ${part + 1}`;
    else text += `${text ? ', ' : ''}${wordsOf(String(part))}`;
  }
  return text || 'the answer';
};

function issueText(issue: z.core.$ZodIssue): string {
  if (issue.code === 'too_big') {
    return issue.origin === 'string'
      ? `is too long. The most is ${issue.maximum} characters.`
      : `has too many. The most is ${issue.maximum}.`;
  }
  if (issue.code === 'too_small')
    return issue.origin === 'string' ? 'is empty.' : 'needs at least one.';
  if (issue.code === 'invalid_type') return 'is missing or not in the right form.';
  if (issue.code === 'invalid_value') return `must be one of: ${issue.values.join(', ')}.`;
  return `${issue.message}.`;
}

const MAX_SHAPE_PROBLEMS = 12;

export function readShape(
  value: unknown,
): { draft: OwnDraft; problems: [] } | { draft: null; problems: OwnProblem[] } {
  const parsed = ownDraftSchema.safeParse(fit(value, OWN_SHAPE));
  if (parsed.success) return { draft: parsed.data, problems: [] };
  return {
    draft: null,
    problems: parsed.error.issues.slice(0, MAX_SHAPE_PROBLEMS).map((issue) => ({
      where: 'Shape',
      sentence: null,
      reason: `${placeOf(issue.path)} ${issueText(issue)}`.replace(/^./, (c) => c.toUpperCase()),
      nearest: null,
    })),
  };
}
