import { z } from 'zod';
import { COMPANY_SIZE_BANDS, FUNDING_STAGES, INDUSTRIES } from '@/modules/profile';
import { JOB_BOARD_IDS } from '@/lib/job-boards';
import type { FactField } from './schema';

/** Shapes for company records. Company-level public facts only: no people. */

export const BOARD_PROVIDERS = JOB_BOARD_IDS;
export type BoardProvider = (typeof BOARD_PROVIDERS)[number];

const sourceSchema = z.object({
  text: z.string().trim().min(1).max(300),
  url: z
    .string()
    .trim()
    .max(500)
    .regex(/^https:\/\/\S+$/, 'A source link must start with https://')
    .nullish()
    .transform((value) => value ?? null),
  /** YYYY-MM-DD: the day the fact was checked against the source. */
  checkedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish()
    .transform((value) => value ?? null),
});
export type FactSource = z.output<typeof sourceSchema>;

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Enter a domain such as example.com');

/** Facts that may be null, and the source each one needs when it is not. */
const SOURCED: [Exclude<keyof BoardCompanyData, 'board'>, FactField][] = [
  ['industry', 'industry'],
  ['fundingStage', 'funding_stage'],
  ['sizeBand', 'size_band'],
  ['hqLocation', 'hq_location'],
  ['hasIndiaPresence', 'has_india_presence'],
];

const baseSchema = z.object({
  name: z.string().trim().min(1).max(200),
  websiteDomain: domain.nullable(),
  industry: z.enum(INDUSTRIES).nullable(),
  fundingStage: z.enum(FUNDING_STAGES).nullable(),
  sizeBand: z.enum(COMPANY_SIZE_BANDS).nullable(),
  hqLocation: z.string().trim().min(1).max(120).nullable(),
  hasIndiaPresence: z.boolean().nullable(),
  board: z.object({
    provider: z.enum(BOARD_PROVIDERS),
    token: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/),
  }),
  sources: z
    .object({
      name: sourceSchema,
      website_domain: sourceSchema,
      industry: sourceSchema,
      funding_stage: sourceSchema,
      size_band: sourceSchema,
      hq_location: sourceSchema,
      has_india_presence: sourceSchema,
      board: sourceSchema,
    })
    .partial(),
});
type BoardCompanyData = z.output<typeof baseSchema>;

function needSources(value: Omit<BoardCompanyData, 'board'>, context: z.core.$RefinementCtx): void {
  for (const [key, field] of SOURCED) {
    if (value[key] !== null && !value.sources[field]) {
      context.addIssue({
        code: 'custom',
        message: `A source is needed for ${field.replace(/_/g, ' ')}.`,
      });
    }
  }
}

export const boardCompanyInputSchema = baseSchema.superRefine((value, context) => {
  if (!value.sources.board) {
    context.addIssue({ code: 'custom', message: 'Say where the job board was found.' });
  }
  needSources(value, context);
});

/** A made-up company for sample data: no job board, and a name that says it is fictional. */
export const sampleCompanyInputSchema = baseSchema
  .omit({ board: true })
  .extend({
    name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/\(fictional\)/i, 'A sample company must have "(fictional)" in its name.'),
  })
  .superRefine(needSources);
export type SampleCompany = z.output<typeof sampleCompanyInputSchema>;

export type BoardCompanyInput = z.input<typeof boardCompanyInputSchema>;
export type BoardCompany = z.output<typeof boardCompanyInputSchema>;

export interface Fact<T> {
  /** Null: not known. */
  value: T | null;
  source: FactSource | null;
}

export interface CompanyRecord {
  id: number;
  name: string;
  websiteDomain: string | null;
  /** From the curated list or a public job board, not added by a hiring user. */
  isListedByRolish: boolean;
  /** A few words by its own hiring team. Null: nothing was written. */
  about: string | null;
  board: { provider: BoardProvider; token: string } | null;
  boardSource: FactSource | null;
  facts: {
    industry: Fact<string>;
    fundingStage: Fact<string>;
    sizeBand: Fact<string>;
    hqLocation: Fact<string>;
    hasIndiaPresence: Fact<boolean>;
  };
}

export interface BoardCompanyRef {
  id: number;
  name: string;
  provider: BoardProvider;
  token: string;
}
