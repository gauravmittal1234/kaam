import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { getPorts } from '@/ports/registry';
import { addressProblem } from './address';
import { DOWN, findPageForStaff, listBlockedPages, lockPage, updatePage } from './queries';
import { BLOCK_REASONS, type BlockReason } from './types';

/**
 * What staff can do about a public page: find it by its address, take it down for a reason, and
 * allow it again. They are told where it is and whether it is up, never whose it is or what else
 * the person has here; what it says, anybody can read at its address.
 */

export interface StaffPage {
  pageId: number;
  address: string;
  publishedAt: Date | null;
  blockedAt: Date | null;
  blockedReason: BlockReason | null;
}

const NOT_FOUND = 'There is no such page.';

/** A page by its address, or by the whole link as somebody reported it. */
export async function findPublicPage(typed: string): Promise<StaffPage | null> {
  const address = typed
    .trim()
    .toLowerCase()
    .replace(/^.*\/r\//, '')
    .replace(/[/?#].*$/, '');
  return addressProblem(address) === null ? findPageForStaff(address) : null;
}

export const listPagesTakenDown = (limit = 100): Promise<StaffPage[]> => listBlockedPages(limit);

const reasonSchema = z.enum(BLOCK_REASONS);

/** `by` is the staff label ("staff:104"). The public copy and its file are deleted at once. */
export async function blockPublicPage(
  pageId: number,
  options: { reason: BlockReason; by: string },
): Promise<void> {
  const reason = reasonSchema.parse(options.reason);
  const files = await getDb().transaction(async (tx) => {
    const page = await lockPage(tx, pageId);
    if (!page) throw errors.notFound(NOT_FOUND);
    if (page.blockedAt) throw errors.conflict('That page is already down.');
    await updatePage(tx, pageId, { ...DOWN, blockedAt: new Date(), blockedReason: reason });
    await recordAudit(
      {
        action: 'resume_page.blocked',
        subjectType: 'resume_page',
        subjectId: pageId,
        detail: { reason, by: options.by },
      },
      tx,
    );
    return [page.fileKey, page.photoKey, ...page.pictureKeys];
  });
  for (const fileKey of files) {
    if (!fileKey) continue;
    await getPorts()
      .storage.remove(fileKey)
      .catch((error: unknown) => getLogger().warn('resume_page.file_not_removed', { err: error }));
  }
}

/** The person may publish again. Nothing goes back up by itself. */
export async function allowPublicPage(pageId: number, options: { by: string }): Promise<void> {
  await getDb().transaction(async (tx) => {
    const page = await lockPage(tx, pageId);
    if (!page) throw errors.notFound(NOT_FOUND);
    if (!page.blockedAt) throw errors.conflict('That page is not held down by staff.');
    await updatePage(tx, pageId, { blockedAt: null, blockedReason: null });
    await recordAudit(
      {
        action: 'resume_page.allowed',
        subjectType: 'resume_page',
        subjectId: pageId,
        detail: { by: options.by },
      },
      tx,
    );
  });
}
