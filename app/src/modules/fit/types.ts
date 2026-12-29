import { z } from 'zod';
import { CONTACT_KINDS, NO_CONTACT, pageContactSchema } from '@/modules/resumes/types';

/** Shapes and limits of a page for one job. Safe to import from client components. */

export const MOST_ASKS = 10;
export const MOST_PROOFS = 3;
export const NOTE_MAX = 240;
export const ASK_MAX = 140;
/** How often in a day the AI may read a posting beside a profile for one person. */
export const READS_PER_DAY = 12;

/** `proven`: a line of theirs shows it. `partly`: something near it. `gap`: not yet, and said so. */
export const ANSWERS = ['proven', 'partly', 'gap'] as const;
export type Answer = (typeof ANSWERS)[number];
export const ANSWER_LABEL: Record<Answer, string> = {
  proven: 'Shown',
  partly: 'In part',
  gap: 'Not yet',
};

const lineId = z.string().regex(/^[a-z0-9:.]{1,70}$/);

/** One thing the job asks for, in the posting's own words, and what the candidate answers it with. */
export const askSchema = z.object({
  id: z.string().regex(/^a\d{1,3}$/),
  text: z.string().trim().min(2).max(ASK_MAX),
  isMust: z.boolean(),
  answer: z.enum(ANSWERS),
  /** Ids of the person's own lines. Nothing else can stand as proof. */
  proofs: z.array(lineId).max(MOST_PROOFS),
  note: z.string().trim().max(NOTE_MAX),
  /** Left off the page. Only for what the posting calls nice to have. */
  isOff: z.boolean(),
});
export type Ask = z.infer<typeof askSchema>;

export const draftSchema = z.object({
  asks: z.array(askSchema).max(MOST_ASKS),
  contact: pageContactSchema.default(NO_CONTACT),
  showsFile: z.boolean().default(false),
  showsCase: z.boolean().default(false),
});
export type Draft = z.infer<typeof draftSchema>;

/** What the browser may change: never the words of the posting, nor which of them are must-haves. */
export const editSchema = z.object({
  asks: z
    .array(askSchema.pick({ id: true, answer: true, proofs: true, note: true, isOff: true }))
    .max(MOST_ASKS),
  contact: pageContactSchema,
  showsFile: z.boolean(),
  showsCase: z.boolean(),
});
export type Edit = z.infer<typeof editSchema>;

// --- the page ----------------------------------------------------------------------

const words = z.string().max(4000);
export const PLACE_KINDS = ['job', 'project', 'study', 'skills', 'more'] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** The page as it is shown and as it is kept. Places and lines are named by where they stand. */
export const fitPageSchema = z.object({
  name: words,
  headline: words.nullable(),
  roleTitle: words,
  companyName: words,
  contact: z.array(
    z.object({ kind: z.enum(CONTACT_KINDS), text: words, href: z.string().max(400).nullable() }),
  ),
  asks: z.array(
    z.object({
      text: words,
      isMust: z.boolean(),
      answer: z.enum(ANSWERS),
      proofs: z.array(
        z.object({
          text: words,
          where: words.nullable(),
          place: z.number().int(),
          /** Null: the whole job or study is the proof. */
          line: z.number().int().nullable(),
        }),
      ),
      note: words,
    }),
  ),
  /** Something nice to have was left off, so the count speaks of this page and not of the job. */
  isShort: z.boolean(),
  places: z.array(
    z.object({
      kind: z.enum(PLACE_KINDS),
      title: words,
      org: words.nullable(),
      dates: words.nullable(),
      link: z.object({ text: words, href: z.string().max(400) }).nullable(),
      lines: z.array(words),
    }),
  ),
});
export type FitPage = z.infer<typeof fitPageSchema>;
export type FitAsk = FitPage['asks'][number];
export type FitPlace = FitPage['places'][number];

/** What is kept when it is published. */
export const contentSchema = z.object({
  page: fitPageSchema,
  hasFile: z.boolean(),
  /** The pitch whose case study is linked. Its address is looked up when the page is read. */
  casePitchId: z.number().int().nullable(),
});
export type Content = z.infer<typeof contentSchema>;

/** What a candidate sees while they work on it. */
export interface FitState {
  id: number;
  roleId: number | null;
  /** Null: nothing can be opened any more. */
  jobHref: string | null;
  isJobOpen: boolean;
  url: string | null;
  isLive: boolean;
  publishedAt: Date | null;
  /** Up, and what people see is not what the draft says now. */
  isBehind: boolean;
  /** The posting or the profile changed since it was read. */
  isOldReading: boolean;
  readsLeft: number;
  views: { count: number; last: Date | null };
  /** There is a case study of a pitch for this job that can be opened by its link. */
  hasCase: boolean;
}
