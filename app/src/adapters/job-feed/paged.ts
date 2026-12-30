import { createHash } from 'node:crypto';
import { JobFeedError, type FeedResult, type FeedRole } from '@/ports/job-feed';
import { idOf } from './shared';

/**
 * For a board whose list comes in pages and has no descriptions, so that each posting costs a
 * request of its own. A posting is read once, and again only when the list says something else
 * about it. A new reader gives the two requests and how to read their answers; the counting,
 * the pauses and what to do when the board stops answering are here.
 */

/** Between two requests to one board. */
export const REQUEST_PAUSE_MS = 1000;
/** The rest waits for the next go, so that one large company does not hold up the others. */
export const MAX_DETAILS = 300;
/** This many postings in a row that cannot be read: their shape has changed. */
const GIVE_UP_AFTER = 5;

export interface Pages {
  items: unknown[];
  /** False when the list may be missing some postings. */
  isWhole: boolean;
}

/** Every page of a list. A page that cannot be read fails the whole: half a list says nothing. */
export async function readPages(input: {
  size: number;
  maxPages: number;
  sleep: (ms: number) => Promise<void>;
  readPage: (offset: number) => Promise<{ items: unknown[]; total: number }>;
}): Promise<Pages> {
  const items: unknown[] = [];
  for (let number = 0; number < input.maxPages; number += 1) {
    if (number > 0) await input.sleep(REQUEST_PAUSE_MS);
    const page = await input.readPage(number * input.size);
    items.push(...page.items);
    if (items.length >= page.total) return { items, isWhole: true };
    if (page.items.length < input.size) break;
  }
  return { items, isWhole: false };
}

/** `rules` is raised when a board is read differently: every posting is then read again. */
export const listHash = (rules: number, item: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify([rules, item]))
    .digest('hex');

export async function readDetails(input: {
  pages: Pages;
  /** The id of a posting in the list, and the hash of what the list says. Null: unreadable. */
  entryOf: (item: unknown) => { id: string; hash: string } | null;
  /** Null: it cannot be read. May throw what `fetchFeedJson` throws. */
  readOne: (id: string, hash: string) => Promise<FeedRole | null>;
  known?: ReadonlyMap<string, string>;
  maxDetails?: number;
  sleep: (ms: number) => Promise<void>;
}): Promise<FeedResult> {
  const { known, maxDetails = MAX_DETAILS } = input;
  const skippedIds: string[] = [];
  const unchangedIds: string[] = [];
  const toRead = new Map<string, string>();
  let skipped = 0;
  for (const item of input.pages.items) {
    const entry = input.entryOf(item);
    if (!entry) {
      skipped += 1;
      const id = idOf(item);
      if (id !== null) skippedIds.push(id);
    } else if (known?.get(entry.id) === entry.hash) unchangedIds.push(entry.id);
    else toRead.set(entry.id, entry.hash);
  }

  const roles: FeedRole[] = [];
  const pendingIds: string[] = [];
  let isCutShort = false;
  let asked = 0;
  let unreadInARow = 0;
  for (const [id, hash] of toRead) {
    if (isCutShort || asked >= maxDetails) {
      pendingIds.push(id);
      continue;
    }
    await input.sleep(REQUEST_PAUSE_MS);
    asked += 1;
    try {
      const role = await input.readOne(id, hash);
      if (role) {
        roles.push(role);
        unreadInARow = 0;
        continue;
      }
      skipped += 1;
      skippedIds.push(id);
      unreadInARow += 1;
      if (unreadInARow >= GIVE_UP_AFTER) isCutShort = true;
    } catch (error) {
      if (!(error instanceof JobFeedError)) throw error;
      // Taken down since the list was read.
      if (error.kind === 'not_found') continue;
      // What was read is kept. The others are still on the board, and are read next time.
      isCutShort = true;
      pendingIds.push(id);
    }
  }
  return {
    roles,
    skipped,
    skippedIds,
    unchangedIds,
    pendingIds,
    isCutShort,
    isIncomplete: !input.pages.isWhole,
  };
}
