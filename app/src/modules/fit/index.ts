import { createHash, randomBytes } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { readInput } from '@/lib/typed-text';
import { isAccountOpen } from '@/modules/account-deletion';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { companyLogosByName } from '@/modules/companies';
import { looksAutomated } from '@/modules/outreach';
import { PAGE_VIEW_GAP_SECONDS } from '@/modules/outreach/types';
import { getPitchIdsForRoles } from '@/modules/pitch';
import {
  fileNameFor,
  getResumeSettings,
  getResumeSource,
  getWebPage,
  publicCopyOf,
  type ResumeSettings,
  type ResumeSource,
} from '@/modules/resumes';
import { layoutOf, thisMonth } from '@/modules/resumes/layout';
import { layoutPdf } from '@/modules/resumes/pdf';
import { companyKey } from '@/modules/resumes/web-resume/read';
import { getRole, type RoleDetail } from '@/modules/roles';
import { LlmError } from '@/ports/llm';
import { getPorts } from '@/ports/registry';
import { askedByRule } from './asks';
import { buildPage } from './build';
import { finder, ownPlaces, type OwnPlace } from './lines';
import {
  countRunsSince,
  countViews,
  findForPitch,
  findForRole,
  findLive,
  findLiveCase,
  insertPage,
  insertRun,
  insertView,
  listOwn,
  loadOwn,
  lockOwn,
  putUp,
  removePage,
  saveDraft,
  takeDown,
  type FitRow,
} from './queries';
import { READ_TASK, readWithAi } from './read';
import {
  contentSchema,
  draftSchema,
  editSchema,
  READS_PER_DAY,
  type Ask,
  type Content,
  type Draft,
  type FitPage,
  type FitState,
} from './types';

export type { FitPage, FitState } from './types';

/**
 * "Your page for this job": what the posting asks for beside the person's own work that answers
 * it, on a link they give out themselves. What people see is a copy made on Publish. It holds no
 * score, no pay, no other job, and nothing the person hid on their resume.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND = 'That page was not found.';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const newToken = () => randomBytes(32).toString('base64url');
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

export const fitUrl = (token: string) => `${getConfig().appUrl}/for/${token}`;

// --- reading a posting -------------------------------------------------------------

const readKeyOf = (posting: string, places: readonly OwnPlace[]) =>
  sha256(
    JSON.stringify([
      posting,
      places.map(({ id, title, dates, lines }) => [id, title, dates, lines]),
    ]),
  );

async function own(userId: number): Promise<{ source: ResumeSource; settings: ResumeSettings }> {
  const [source, settings] = await Promise.all([
    getResumeSource(userId),
    getResumeSettings(userId),
  ]);
  if (!source) throw errors.conflict('Set up your profile first.');
  return { source, settings };
}

/** Whether there is a posting to answer: a company written to without one asks for nothing. */
export const canHavePage = (role: Pick<RoleDetail, 'isDirect' | 'descriptionText'>): boolean =>
  !role.isDirect && role.descriptionText.trim().length > 0;

/** One run is claimed before the call, so that many presses at once cannot pass the limit. */
async function claimRun(userId: number, now: Date): Promise<boolean> {
  if (getConfig().adapters.llm === 'off' || !(await hasAiBudgetFor(READ_TASK))) return false;
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `fit:${userId}`);
    if ((await countRunsSince(userId, new Date(now.getTime() - DAY_MS), tx)) >= READS_PER_DAY) {
      return false;
    }
    await insertRun(userId, now, tx);
    return true;
  });
}

/** The AI's reading, checked. Over a limit, or when it fails, the rules' own. Never an error. */
async function readPosting(userId: number, posting: string, places: OwnPlace[], now: Date) {
  if (await claimRun(userId, now)) {
    try {
      return await readWithAi(posting, places);
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      getLogger().warn('fit.not_read', { userId, kind: error.kind });
    }
  }
  return askedByRule(posting, places);
}

/** The person's page for a job, made if there is none. One press, and the same page every time. */
export async function makePage(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ pageId: number }> {
  const role = await getRole(roleId, userId);
  if (!role) throw errors.notFound('That job was not found.');
  const known = await findForRole(userId, roleId);
  if (known) return { pageId: known.id };
  if (!canHavePage(role)) {
    throw errors.conflict('There is no posting to answer here, so there is no page to make.');
  }
  const { source, settings } = await own(userId);
  const places = ownPlaces(source, settings, now);
  const asks = await readPosting(userId, role.descriptionText, places, now);
  if (asks.length === 0) {
    throw errors.conflict(
      'This posting does not say what it asks for, so there is nothing for a page to answer.',
    );
  }
  // What they already chose to show people on their page on the web is where this one starts.
  const { contact } = await getWebPage(userId);
  const draft: Draft = { asks, contact, showsFile: false, showsCase: false };
  const pageId = await inSqlTransaction((tx) =>
    insertPage(
      {
        userId,
        roleId,
        roleTitle: role.title,
        companyName: role.companyName,
        draft,
        readKey: readKeyOf(role.descriptionText, places),
      },
      tx,
    ),
  );
  return { pageId };
}

const draftOf = (row: FitRow): Draft => {
  const parsed = draftSchema.safeParse(row.draft);
  if (!parsed.success) throw errors.internal('fit draft cannot be read');
  return parsed.data;
};
const isSameAsk = (a: Ask, b: Ask) => a.text.toLowerCase() === b.text.toLowerCase();

/** Read the posting again beside the profile as it is now. Answers with words of theirs stay. */
export async function readAgain(userId: number, pageId: number, now = new Date()): Promise<void> {
  const row = await loadOwn(userId, pageId);
  if (!row) throw errors.notFound(NOT_FOUND);
  const role = row.role_id ? await getRole(row.role_id, userId) : null;
  if (!role) throw errors.conflict('The job is no longer on Rolish, so it cannot be read again.');
  const { source, settings } = await own(userId);
  const places = ownPlaces(source, settings, now);
  const key = readKeyOf(role.descriptionText, places);
  // The same posting beside the same profile gives the same answer, so it is not paid for twice.
  if (key === row.read_key) return;
  const runs = await countRunsSince(userId, new Date(now.getTime() - DAY_MS));
  if (runs >= READS_PER_DAY) {
    throw errors.rateLimited(`You can do this ${READS_PER_DAY} times a day. Try again tomorrow.`);
  }
  const read = await readPosting(userId, role.descriptionText, places, now);
  if (read.length === 0) throw errors.conflict('The posting no longer says what it asks for.');
  const find = finder(places);
  await inSqlTransaction(async (tx) => {
    const latest = await lockOwn(tx, userId, pageId);
    if (!latest) throw errors.notFound(NOT_FOUND);
    const draft = draftOf(latest);
    const asks = read.map((ask) => {
      const before = draft.asks.find((each) => isSameAsk(each, ask));
      return before && (before.note || before.isOff)
        ? {
            ...before,
            id: ask.id,
            isMust: ask.isMust,
            proofs: before.proofs.filter((id) => find(id)),
          }
        : ask;
    });
    await saveDraft(tx, pageId, { ...draft, asks }, key);
  });
}

// --- working on it -----------------------------------------------------------------

export interface FitWork {
  state: FitState;
  draft: Draft;
  source: ResumeSource;
  /** What the browser needs to draw the page, and nothing they typed for other pages. */
  settings: ResumeSettings;
  job: { roleTitle: string; companyName: string };
  /** By the name of the company, as `companyKey` writes it. */
  logos: Record<string, string>;
}

const jobOf = (row: Pick<FitRow, 'role_title' | 'company_name'>) => ({
  roleTitle: row.role_title,
  companyName: row.company_name,
});

async function contentOf(
  row: FitRow,
  draft: Draft,
  { source, settings }: { source: ResumeSource; settings: ResumeSettings },
  casePitchId: number | null,
): Promise<Content> {
  return {
    page: buildPage(source, settings, draft, jobOf(row)),
    hasFile: draft.showsFile,
    casePitchId: draft.showsCase ? casePitchId : null,
  };
}
/** Whether the file would say something else too: it holds more than the page does. */
const hashOf = (content: Content, file: string | null) => sha256(JSON.stringify([content, file]));
const fileHash = (draft: Draft, person: { source: ResumeSource; settings: ResumeSettings }) =>
  draft.showsFile ? publicCopyOf(person.source, person.settings, draft.contact).hash : null;

async function caseOf(userId: number, roleId: number | null): Promise<number | null> {
  if (roleId === null) return null;
  const pitchId = (await getPitchIdsForRoles(userId, [roleId])).get(roleId);
  return pitchId && (await findLiveCase(userId, pitchId)) ? pitchId : null;
}

/** The logos we hold for the places worked at, looked up when the page is shown and never stored. */
const logosOf = (names: (string | null)[]) =>
  companyLogosByName(names.flatMap((name) => (name ? [companyKey(name)] : [])));

export async function getWork(
  userId: number,
  pageId: number,
  now = new Date(),
): Promise<FitWork | null> {
  const row = await loadOwn(userId, pageId);
  const source = row ? await getResumeSource(userId) : null;
  if (!row || !source) return null;
  const settings = await getResumeSettings(userId);
  const [role, views, runs, casePitchId, logos] = await Promise.all([
    row.role_id ? getRole(row.role_id, userId) : null,
    countViews(row.id),
    countRunsSince(userId, new Date(now.getTime() - DAY_MS)),
    caseOf(userId, row.role_id),
    logosOf(source.experience.map(({ company }) => company)),
  ]);
  const draft = draftOf(row);
  const person = { source, settings };
  const isLive = row.published_at !== null;
  const content = await contentOf(row, draft, person, casePitchId);
  return {
    draft,
    source,
    settings,
    job: jobOf(row),
    logos,
    state: {
      id: row.id,
      roleId: row.role_id,
      jobHref: role ? `/matches/${role.id}` : null,
      isJobOpen: role?.isOpen ?? false,
      url: row.token ? fitUrl(row.token) : null,
      isLive,
      publishedAt: row.published_at,
      isBehind: isLive && hashOf(content, fileHash(draft, person)) !== row.content_hash,
      isOldReading:
        role !== null &&
        readKeyOf(role.descriptionText, ownPlaces(source, settings, now)) !== row.read_key,
      readsLeft: Math.max(0, READS_PER_DAY - runs),
      views,
      hasCase: casePitchId !== null,
    },
  };
}

/** Their choices. The posting's words, and which of them are must-haves, stay as they were read. */
export async function saveWork(userId: number, pageId: number, input: unknown): Promise<void> {
  const edit = readInput(editSchema, input);
  const { source, settings } = await own(userId);
  const find = finder(ownPlaces(source, settings));
  await inSqlTransaction(async (tx) => {
    const row = await lockOwn(tx, userId, pageId);
    if (!row) throw errors.notFound(NOT_FOUND);
    const draft = draftOf(row);
    const place = new Map(edit.asks.map(({ id }, index) => [id, index]));
    const asks = draft.asks
      .map((ask) => {
        const said = edit.asks.find(({ id }) => id === ask.id);
        if (!said) return ask;
        return {
          ...ask,
          answer: said.answer,
          note: said.note,
          proofs: [...new Set(said.proofs)].filter((id) => find(id)),
          isOff: said.isOff && !ask.isMust,
        };
      })
      .sort((a, b) => (place.get(a.id) ?? 99) - (place.get(b.id) ?? 99));
    const { contact, showsFile, showsCase } = edit;
    await saveDraft(tx, pageId, { asks, contact, showsFile, showsCase });
  });
}

// --- putting it up -----------------------------------------------------------------

async function removeFile(key: string | null): Promise<void> {
  if (!key) return;
  try {
    await getPorts().storage.remove(key);
  } catch (error) {
    // Nothing points at it any more, so it can no longer be reached.
    getLogger().warn('fit.file_not_removed', { err: error });
  }
}

export async function publishPage(userId: number, pageId: number): Promise<{ url: string }> {
  const seen = await loadOwn(userId, pageId);
  if (!seen) throw errors.notFound(NOT_FOUND);
  if ((await getWebPage(userId)).blocked) {
    throw errors.conflict('Rolish took your page on the web down, so nothing can be published.');
  }
  const person = await own(userId);
  const draft = draftOf(seen);
  const content = await contentOf(seen, draft, person, await caseOf(userId, seen.role_id));
  if (content.page.asks.length === 0) throw errors.conflict('There is nothing on this page yet.');
  // The file is made and kept first: a page is never up with a download that does not work.
  let fileKey: string | null = null;
  if (draft.showsFile) {
    const copy = publicCopyOf(person.source, person.settings, draft.contact);
    fileKey = `fit-pages/${userId}/${randomBytes(16).toString('hex')}.pdf`;
    await getPorts().storage.put(
      fileKey,
      await layoutPdf(layoutOf(person.source, copy.open, { now: thisMonth() }), copy.look),
      { contentType: 'application/pdf' },
    );
  }
  let before: FitRow;
  let token: string;
  try {
    [before, token] = await inSqlTransaction(async (tx) => {
      const row = await lockOwn(tx, userId, pageId);
      // An account that closes meanwhile is erased by a worker that will not come back for this.
      if (!row || !(await isAccountOpen(userId))) throw errors.notFound(NOT_FOUND);
      const address = row.token ?? newToken();
      const hash = hashOf(content, fileHash(draft, person));
      await putUp(tx, pageId, { token: address, content, hash, fileKey });
      return [row, address];
    });
  } catch (error) {
    await removeFile(fileKey);
    throw error;
  }
  await removeFile(before.file_key);
  await recordAudit({
    actorUserId: userId,
    action: before.published_at ? 'fit_page.updated' : 'fit_page.published',
    subjectType: 'fit_page',
    subjectId: pageId,
  });
  return { url: fitUrl(token) };
}

/** Down at once. The same link works again if they publish it again. */
export async function takeDownPage(userId: number, pageId: number): Promise<void> {
  const row = await inSqlTransaction(async (tx) => {
    const found = await lockOwn(tx, userId, pageId);
    if (!found) throw errors.notFound(NOT_FOUND);
    if (found.published_at) await takeDown(tx, pageId);
    return found;
  });
  if (!row.published_at) return;
  await removeFile(row.file_key);
  await recordAudit({
    actorUserId: userId,
    action: 'fit_page.taken_down',
    subjectType: 'fit_page',
    subjectId: pageId,
  });
}

/** Gone, with its link and its count. */
export async function deletePage(userId: number, pageId: number): Promise<void> {
  const row = await inSqlTransaction(async (tx) => {
    const found = await lockOwn(tx, userId, pageId);
    if (!found) throw errors.notFound(NOT_FOUND);
    await removePage(tx, pageId);
    return found;
  });
  await removeFile(row.file_key);
}

export interface FitListItem {
  id: number;
  roleTitle: string;
  companyName: string;
  isLive: boolean;
  isJobOpen: boolean;
  views: number;
  lastViewedAt: Date | null;
  updatedAt: Date;
}
export async function listPages(userId: number): Promise<FitListItem[]> {
  return (await listOwn(userId)).map((row) => ({
    id: row.id,
    roleTitle: row.role_title,
    companyName: row.company_name,
    isLive: row.is_live,
    isJobOpen: row.is_open,
    views: row.views,
    lastViewedAt: row.last_viewed_at,
    updatedAt: row.updated_at,
  }));
}

/** Their page for a job, for the places that offer one. The link only while it is up. */
export async function getPageForRole(
  userId: number,
  roleId: number,
): Promise<{ id: number; url: string | null } | null> {
  const page = await findForRole(userId, roleId);
  return page ? { id: page.id, url: page.is_live && page.token ? fitUrl(page.token) : null } : null;
}

/** The same from a pitch. A pitch to a company without a posting has no job to answer: null. */
export async function getPageForPitch(
  userId: number,
  pitchId: number,
): Promise<{ roleId: number; id: number | null; url: string | null } | null> {
  const found = await findForPitch(userId, pitchId);
  const role = found && (await getRole(found.role_id, userId));
  if (!found || !role || (found.id === null && !canHavePage(role))) return null;
  return {
    roleId: found.role_id,
    id: found.id,
    url: found.is_live && found.token ? fitUrl(found.token) : null,
  };
}

// --- what anybody with the link sees -----------------------------------------------

export interface PublicFit {
  page: FitPage;
  hasFile: boolean;
  /** Where the case study is, while its own page is up. */
  casePath: string | null;
  /** By the name of the company, as `companyKey` writes it. */
  logos: Record<string, string>;
}

async function readLive(token: string) {
  if (!TOKEN.test(token)) return null;
  const row = await findLive(token);
  if (!row) return null;
  const content = contentSchema.safeParse(row.content);
  if (!content.success) {
    getLogger().error('fit.unreadable', { pageId: row.id });
    return null;
  }
  return { row, content: content.data };
}

/** Null for every reason there may be nothing: they look alike. */
export async function getPublicFit(token: string): Promise<PublicFit | null> {
  const live = await readLive(token);
  if (!live) return null;
  const { page, casePitchId } = live.content;
  const [study, logos] = await Promise.all([
    casePitchId === null ? null : findLiveCase(live.row.user_id, casePitchId),
    logosOf(page.places.map(({ kind, org }) => (kind === 'job' ? org : null))),
  ]);
  return {
    page,
    hasFile: live.row.file_key !== null,
    casePath: study ? `/p/${study}` : null,
    logos,
  };
}

/** A time and nothing else, as for a pitch's page: not the owner, not a program, not twice a minute. */
export async function recordFitView(
  token: string,
  viewer: { userAgent: string | null; viewerUserId: number | null; now?: Date },
): Promise<boolean> {
  if (!TOKEN.test(token) || looksAutomated(viewer.userAgent)) return false;
  const row = await findLive(token);
  if (!row || row.user_id === viewer.viewerUserId) return false;
  const now = viewer.now ?? new Date();
  return inSqlTransaction(async (tx) => {
    await lockKey(tx, `fit-view:${row.id}`);
    const { last } = await countViews(row.id, tx);
    if (last && now.getTime() - last.getTime() < PAGE_VIEW_GAP_SECONDS * 1000) return false;
    await insertView(tx, row.id, now);
    return true;
  });
}

export async function getPublicFitFile(
  token: string,
): Promise<{ bytes: Uint8Array; name: string } | null> {
  const live = await readLive(token);
  if (!live?.row.file_key) return null;
  const bytes = await getPorts().storage.get(live.row.file_key);
  return bytes ? { bytes, name: fileNameFor(live.content.page.name, 'Resume', 'pdf') } : null;
}
