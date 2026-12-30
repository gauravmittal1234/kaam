import { z } from 'zod';
import { PanelApi, PanelApiError } from '../api';
import {
  NEEDS,
  nextResponseSchema,
  RUNNER_SITES,
  STOPS,
  PROFILE_RESUME_SITES,
  type Report,
  type RestoreReport,
  type RunnerSite,
} from './contract';

const BASE = '/api/panel/apply';
const MAX_RESUME = 10 * 1024 * 1024;

/**
 * What waits, and what needs the person. A server without it answers 404, and the panel says only
 * what happened in this browser.
 */
const row = z.object({
  id: z.number().int().positive(),
  site: z.enum(RUNNER_SITES),
  title: z.string(),
  company: z.string(),
});
const needing = row.extend({
  // A newer Rolish may know more reasons than this version. The page is there to look at.
  reason: z.enum(NEEDS).catch('changed_page'),
  questions: z
    .array(z.object({ question: z.string(), options: z.array(z.string()).optional() }))
    .default([]),
});
/** The rows this version can show. One of a site it does not know hides only itself. */
const rows = <T extends z.ZodType>(kind: T) =>
  z
    .array(z.unknown())
    .transform((all) => all.flatMap((it) => kind.safeParse(it).data ?? []) as z.infer<T>[]);
const siteRow = z.object({
  site: z.enum(RUNNER_SITES),
  isOn: z.boolean(),
  mayPress: z.boolean(),
  perDay: z.number(),
  usedToday: z.number(),
  // A reason of a newer Rolish is a reason all the same.
  stopped: z.enum(STOPS).nullable().catch('off'),
});
/** A resume that has to go on their profile with no application, or could not. */
const restoreRow = z.object({
  site: z.enum(PROFILE_RESUME_SITES),
  purpose: z.enum(['usual', 'try']).default('usual'),
  state: z.enum(['held', 'due', 'running', 'failed']),
});
export type SiteRow = z.infer<typeof siteRow>;
/** Without word of the sites none is on. */
export const listResponseSchema = z.object({
  waiting: rows(row),
  needsYou: rows(needing),
  sites: rows(siteRow).default([]),
  restore: restoreRow.nullable().catch(null).default(null),
});
export type ApplyList = z.infer<typeof listResponseSchema>;

/** The runner's part of talking to Rolish. A request that hangs is a request that failed. */
export class ApplyApi extends PanelApi {
  constructor(
    private readonly rolish: string,
    getToken: () => Promise<string | null>,
    fetchFn: typeof fetch = (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }),
  ) {
    super(rolish, getToken, fetchFn);
  }

  /** One application, or a resume for their profile, or neither. */
  next = (sites: RunnerSite[]) => this.post(`${BASE}/next`, { sites }, nextResponseSchema);
  /** Resolves only when Rolish has said that it has it. */
  report = async (id: number, report: Report): Promise<void> => {
    await this.post(`${BASE}/${id}/report`, report, z.object({}));
  };
  reportRestore = async (report: RestoreReport): Promise<void> => {
    await this.post(`${BASE}/restore/report`, report, z.object({}));
  };
  /** What is there, and how each site stands: the switch, the day and who presses are kept there. */
  list = () => this.post(`${BASE}/list`, {}, listResponseSchema);

  /** The PDF, from Rolish alone, whatever address the task carries. */
  async pdf(address: string): Promise<string> {
    const url = new URL(address, this.rolish);
    if (url.origin !== this.rolish || !url.pathname.startsWith(`${BASE}/`)) {
      throw new Error('The resume is not at Rolish.');
    }
    const path = `${url.pathname}${url.search}`;
    // Read only, and nothing was sent yet: one slow or broken download must not end an application.
    const bytes = await this.bytes(path).catch((error: unknown) => {
      if (error instanceof PanelApiError && error.code !== 'network') throw error;
      return this.bytes(path);
    });
    if (bytes.length > MAX_RESUME || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
      throw new Error('The resume is not a PDF.');
    }
    let text = '';
    for (let at = 0; at < bytes.length; at += 8192) {
      text += String.fromCharCode(...bytes.subarray(at, at + 8192));
    }
    return btoa(text);
  }

  private async bytes(path: string): Promise<Uint8Array> {
    const response = await this.send(path, null, true);
    if (!response.ok) throw await this.refusal(response);
    return new Uint8Array(await response.arrayBuffer());
  }
}
