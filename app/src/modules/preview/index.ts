import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import { isForEveryone } from '@/lib/job-boards';
import { parseLakh } from '@/lib/rupees';
import { getCatalogue } from '@/modules/job-search';
import { listSharedRolesById } from '@/modules/roles';
import { KIND_LIST, MAX_YEARS } from './choices';
import {
  chooseRoles,
  fromList,
  nearRoles,
  isPlace,
  keep,
  SHOWN,
  type OpenRole,
  type PreviewRole,
} from './fit';
import { ideaFor, readingOf, type Idea } from './idea';
import { loadPublicPostings, loadStillOpen } from './queries';
import type { ResumeLine } from './resume';

/**
 * Open roles for someone who has no account (/preview). What they type is compared and
 * forgotten: it is not stored, logged or put in an address. Off unless PREVIEW_ENABLED=1.
 */

export type { PreviewRole } from './fit';
export { readResumeFile, readResumeText, type ResumeLine } from './resume';

export const isPreviewOn = (): boolean => getConfig().isPreviewOn;

/** Whether that visitor may add a resume too: PREVIEW_RESUME_ENABLED=1 as well. */
export const isPreviewResumeOn = (): boolean => getConfig().isPreviewResumeOn;

const MOST_UNREAD = 500;
const KEEP_MS = 5 * 60_000;
/** Read past the ones shown, in case one has closed since the list was read. */
const SPARE = 5;
const NEAR = 3;

const answersSchema = z.object({
  kind: z.enum(KIND_LIST, { message: 'Choose the kind of work.' }),
  years: z
    .string({ message: 'Enter your years of experience.' })
    .trim()
    .regex(/^\d{1,2}$/, 'Enter your years of experience as a whole number, such as 4.')
    .transform(Number)
    .refine((years) => years <= MAX_YEARS, `Enter ${MAX_YEARS} years or fewer.`),
  place: z
    .string({ message: 'Choose a city or remote.' })
    .refine(isPlace, 'Choose a city or remote.'),
  pay: z
    .string()
    .trim()
    .max(12, 'Enter the pay in lakh a year, such as 18.')
    .nullish()
    .transform((text, context) => {
      if (!text) return null;
      const rupees = parseLakh(text);
      // Over ten crore is a sum typed in rupees, not in lakh.
      if (rupees !== null && rupees > 0 && rupees <= 100_000_000) return rupees;
      context.addIssue({ code: 'custom', message: 'Enter the pay in lakh a year, such as 18.' });
      return z.NEVER;
    }),
});

/** Up to five open roles that fit the answers, best first. */
export async function previewRoles(
  input: unknown,
  options: { now?: number } = {},
): Promise<PreviewRole[]> {
  return (await searchRoles(input, options)).roles;
}

export interface Found {
  /** Up to five that fit, best first. */
  roles: PreviewRole[];
  /** Only when none fits: the nearest, each with what is different. */
  near: PreviewRole[];
}

export async function searchRoles(
  input: unknown,
  { now = Date.now() }: { now?: number } = {},
): Promise<Found> {
  const parsed = answersSchema.safeParse(input);
  if (!parsed.success)
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check your answers.');
  const { pay, ...rest } = parsed.data;
  const answers = { ...rest, lowestPayInr: pay };
  const all = await openRoles(now);
  const roles = await stillOpen(chooseRoles(all, answers, SHOWN + SPARE));
  const near =
    roles.length > 0 ? [] : await stillOpen(nearRoles(all, answers, SHOWN + SPARE), NEAR);
  return { roles, near };
}

async function stillOpen(chosen: PreviewRole[], count = SHOWN): Promise<PreviewRole[]> {
  if (chosen.length === 0) return [];
  const open = await loadStillOpen(chosen.map((role) => role.roleId));
  return chosen.filter((role) => open.has(role.roleId)).slice(0, count);
}

export interface RoleIdea extends Idea {
  roleId: number;
}

const roleIdsSchema = z.array(z.number().int().positive().max(2_147_483_647)).min(1).max(SHOWN);

/**
 * For each of these jobs that anyone may see: what it needs beside what this resume says. One
 * reading answers for all of them, so the resume is not needed again when another job is picked.
 */
export async function ideasFor(lines: ResumeLine[], roleIds: unknown): Promise<RoleIdea[]> {
  const parsed = roleIdsSchema.safeParse(roleIds);
  if (!parsed.success) throw errors.validation('Search for jobs first, then add your resume.');
  const reading = readingOf(lines);
  if (reading.deeds.length === 0 && reading.listed.length === 0) {
    throw errors.validation(
      'We read your resume, but found no list of skills and no line that starts with something you did, such as “Built” or “Managed”. We compare only those.',
    );
  }
  const postings = await loadPublicPostings(parsed.data);
  return postings.map(({ id, text }) => ({ roleId: id, ...ideaFor(text, reading) }));
}

/** One reading of every open role serves all visitors for a few minutes. */
let kept: { at: number; roles: Promise<OpenRole[]> } | null = null;

export const forgetRoles = (): void => void (kept = null);

function openRoles(now: number): Promise<OpenRole[]> {
  if (kept && now - kept.at < KEEP_MS) return kept.roles;
  const mine = { at: now, roles: readRoles(now) };
  kept = mine;
  mine.roles.catch(() => {
    if (kept === mine) kept = null;
  });
  return mine.roles;
}

/** From the list of all jobs. Only postings that came within the last minutes are read here. */
async function readRoles(now: number): Promise<OpenRole[]> {
  const { open } = await getCatalogue(new Date(now));
  const shown = open.filter(
    (job) =>
      job.isCompanyReviewed &&
      isForEveryone(job.provider) &&
      (job.isInIndia || job.remote !== null) &&
      // An address in a title would show someone's contact to strangers.
      !job.title.includes('@'),
  );
  const unread = shown.filter((job) => !job.isRead).slice(0, MOST_UNREAD);
  const names = new Map(unread.map((job) => [job.id, job.companyName]));
  const read = await listSharedRolesById([...names.keys()]);
  return [
    ...shown.filter((job) => job.isRead).map(fromList),
    ...read.map((role) => keep(role, names.get(role.id) ?? '')),
  ];
}
