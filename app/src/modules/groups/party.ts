import { inSqlTransaction, lockKey } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { countWeeks } from '@/modules/funnel/weeks';
import { listSentApplications } from '@/modules/outreach';
import { getPitch, listPitches, type PitchSummary } from '@/modules/pitch';
import { assertCandidate, GROUP_NOT_FOUND, requireMembership } from './access';
import { PARTY_PAGES_EACH } from './constants';
import * as pq from './party-queries';
import * as q from './queries';

/**
 * A search party: two to five friends in a private group. Two things pass between them, each
 * only by the person's own switch or press: how many pitches they sent this week, and a page
 * they want read. Never which companies a count is about, and never pay.
 */

type Clock = { now?: Date };

export interface PartyMember {
  memberId: number;
  displayName: string;
  isYou: boolean;
  /** Sent since Monday, India's clock. Null while they do not show it. Yours is always here. */
  sentThisWeek: number | null;
  isCountShown: boolean;
}

export interface PageToRead {
  readId: number;
  ownerName: string;
  isYours: boolean;
  roleTitle: string;
  companyName: string;
  createdAt: Date;
}

export interface PartyView {
  members: PartyMember[];
  pages: PageToRead[];
  isCountShown: boolean;
}

async function countThisWeek(userId: number, now: Date): Promise<number> {
  const days = (await listSentApplications(userId)).map((sent) => sent.day);
  return countWeeks(days, now, 1)[0]?.count ?? 0;
}

async function assertMember(userId: number, groupId: number): Promise<void> {
  await inSqlTransaction((tx) => requireMembership(tx, userId, groupId));
}

/** What a member of a search party sees of it. Null for a group that is not one. */
export async function getParty(
  userId: number,
  groupId: number,
  options: Clock = {},
): Promise<PartyView | null> {
  await assertCandidate(userId);
  await assertMember(userId, groupId);
  const now = options.now ?? new Date();
  const switches = await pq.loadCountSwitches(groupId);
  if (switches.length === 0) return null;
  const listed = await q.loadMembers(groupId, userId);
  const members = await Promise.all(
    listed.map(async (member): Promise<PartyMember> => {
      const own = switches.find((one) => one.memberId === member.memberId);
      const isCountShown = own?.isShown ?? false;
      return {
        memberId: member.memberId,
        displayName: member.displayName,
        isYou: member.isYou,
        isCountShown,
        // Somebody else's is not even counted unless they show it.
        sentThisWeek:
          own && (member.isYou || isCountShown) ? await countThisWeek(own.userId, now) : null,
      };
    }),
  );
  const rows = await pq.loadPageReads(groupId);
  const owners = [...new Set(rows.map((row) => row.ownerUserId))];
  const pitches = new Map<number, PitchSummary>();
  for (const owner of owners) {
    for (const pitch of await listPitches(owner)) pitches.set(pitch.id, pitch);
  }
  const pages = rows.flatMap((row): PageToRead[] => {
    const pitch = pitches.get(row.pitchId);
    const owner = listed.find((member) => member.memberId === row.ownerMemberId);
    if (!pitch || !owner || owner.isBlockedByYou) return [];
    return [
      {
        readId: row.readId,
        ownerName: owner.displayName,
        isYours: owner.isYou,
        roleTitle: pitch.roleTitle,
        companyName: pitch.companyName,
        createdAt: row.createdAt,
      },
    ];
  });
  return {
    members,
    pages,
    isCountShown: members.find((member) => member.isYou)?.isCountShown ?? false,
  };
}

/** Show or hide the caller's own weekly count in one party. */
export async function setCountShown(
  userId: number,
  groupId: number,
  isShown: unknown,
): Promise<void> {
  await assertCandidate(userId);
  if (typeof isShown !== 'boolean') throw errors.validation('Choose on or off.');
  await inSqlTransaction(async (tx) => {
    const membership = await requireMembership(tx, userId, groupId, { lock: true });
    if (!(await q.loadGroup(groupId, tx))?.isParty) throw errors.notFound(GROUP_NOT_FOUND);
    await pq.setCountSwitch(tx, membership.memberId, isShown);
  });
}

export interface PageToShare {
  pitchId: number;
  roleTitle: string;
  companyName: string;
}

const isWritten = (pitch: PitchSummary) =>
  pitch.status === 'needs_review' || pitch.status === 'approved';

/** The caller's own written pages that this party has not been asked to read yet. */
export async function listPagesToShare(userId: number, groupId: number): Promise<PageToShare[]> {
  await assertCandidate(userId);
  await assertMember(userId, groupId);
  const shared = new Set((await pq.loadPageReads(groupId)).map((row) => row.pitchId));
  return (await listPitches(userId))
    .filter((pitch) => isWritten(pitch) && !shared.has(pitch.id))
    .map(({ id, roleTitle, companyName }) => ({ pitchId: id, roleTitle, companyName }));
}

const PAGE_NOT_FOUND = 'That page was not found.';

/** Let the party read one of the caller's own pages, as it stands whenever they open it. */
export async function askToRead(
  userId: number,
  groupId: number,
  pitchId: number,
  options: Clock = {},
): Promise<void> {
  await assertCandidate(userId);
  const pitch = await getPitch(userId, pitchId);
  if (!pitch?.documents?.caseStudy.body.trim()) throw errors.notFound(PAGE_NOT_FOUND);
  await inSqlTransaction(async (tx) => {
    // The lock leaving takes: a page is never shared by somebody who has just left.
    await lockKey(tx, `group:${groupId}`);
    await requireMembership(tx, userId, groupId, { lock: true });
    if (!(await q.loadGroup(groupId, tx))?.isParty) throw errors.notFound(GROUP_NOT_FOUND);
    const own = (await pq.loadPageReads(groupId, tx)).filter((row) => row.ownerUserId === userId);
    if (own.some((row) => row.pitchId === pitchId)) return;
    if (own.length >= PARTY_PAGES_EACH) {
      throw errors.conflict(
        `You can ask for ${PARTY_PAGES_EACH} pages to be read at a time. Stop sharing one first.`,
      );
    }
    await pq.insertPageRead(tx, groupId, userId, pitchId, options.now ?? new Date());
  });
}

/** Stop sharing one of the caller's own pages. Nobody else can open it after this returns. */
export async function stopReading(userId: number, readId: number): Promise<void> {
  await assertCandidate(userId);
  if ((await pq.deletePageRead(userId, readId)) === 0) throw errors.notFound(PAGE_NOT_FOUND);
}

export interface SharedPage {
  ownerName: string;
  isYours: boolean;
  roleTitle: string;
  companyName: string;
  title: string | null;
  body: string;
}

/** One shared page, for a member of the party. Null for anything else, whatever the reason. */
export async function readPage(
  userId: number,
  groupId: number,
  readId: number,
): Promise<SharedPage | null> {
  await assertCandidate(userId);
  await assertMember(userId, groupId);
  const row = await pq.loadPageRead(groupId, readId);
  if (!row) return null;
  const [pitch, listed] = await Promise.all([
    getPitch(row.ownerUserId, row.pitchId),
    q.loadMembers(groupId, userId),
  ]);
  const owner = listed.find((member) => member.memberId === row.ownerMemberId);
  const page = pitch?.documents?.caseStudy;
  if (!pitch || !page || !owner || owner.isBlockedByYou) return null;
  // The page alone: not the email, the resume, who it goes to or how it was checked.
  return {
    ownerName: owner.displayName,
    isYours: owner.isYou,
    roleTitle: pitch.role.title,
    companyName: pitch.company.name,
    title: page.title,
    body: page.body,
  };
}
