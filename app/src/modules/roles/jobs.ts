import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { isOptionalBoard, JOB_BOARD_IDS } from '@/lib/job-boards';
import { enqueueUnique } from '@/lib/jobs/queue';
import { registerJobHandler, registeredHandlers, type JobHandler } from '@/lib/jobs/worker';
import {
  addMissingCuratedCompanies,
  listBoardCompanies,
  queueCompanyLogo,
} from '@/modules/companies';
import {
  ROLES_CHANGED_JOB,
  ROUND_DONE_JOB,
  SCHEDULE_SYNC_JOB,
  SYNC_COMPANY_JOB,
  syncJobFor,
} from './index';
import {
  bringScheduleForward,
  closeUnseen,
  firstUnannouncedChange,
  forgetOldSyncs,
  isRoundDue,
  isRoundRunning,
  loadReadSince,
  loadRestingBoards,
} from './queries';
import { syncCompanyRoles } from './sync';

/** Background work for roles. Imported once by the worker, which gives each board system a lane. */

const syncEveryMs = () => getConfig().jobSyncHours * 60 * 60 * 1000;
/** Gap between two companies' syncs at one board system, so they are read unhurried. */
const STAGGER_MS = 5_000;
/** How often a round is looked at until its last board is read. */
const ROUND_LOOK_MS = 60 * 1000;
/** A change is told to matching after this long, even while boards are still being read. */
const LONGEST_WAIT_MS = 60 * 60 * 1000;
/** Before going on with a board that had too many new postings for one go. */
const GO_ON_MS = 2 * 60 * 1000;
const SYNC_TIMEOUT_MS = 3 * 60 * 1000;
/** A board with a request for each new posting: 300 of them, a second and a bit apart. */
const LONG_SYNC_TIMEOUT_MS = 15 * 60 * 1000;

/** A board with this many postings is read once a day, whatever JOB_SYNC_HOURS says. */
const LARGE_BOARD = { onBoard: 1000, hours: 22 };
/** Nobody tried to read it for this long: it is new here, or its kind of board was switched on. */
const UNREAD_MS = 48 * 60 * 60 * 1000;
/** Jobs of an optional board that nobody saw for this long are closed. */
const UNSEEN_DAYS = 7;

const syncPayload = z.object({ companyId: z.number().int().positive() });

/** One read for each of these boards, one after the other at each board system. */
async function queueReads(
  companies: Awaited<ReturnType<typeof listBoardCompanies>>,
  start: number,
): Promise<void> {
  const booked = new Map<string, number>();
  for (const { id, provider } of companies) {
    const before = booked.get(provider) ?? 0;
    booked.set(provider, before + 1);
    await enqueueUnique(
      syncJobFor(provider),
      { companyId: id },
      // A board that cannot be read is recorded and tried again next round, not hammered.
      { runAt: new Date(start + before * STAGGER_MS), maxAttempts: 2 },
    );
  }
}

const lookAtRound = () =>
  enqueueUnique(ROUND_DONE_JOB, {}, { runAt: new Date(Date.now() + ROUND_LOOK_MS) });

/**
 * Close the jobs of optional boards that nobody can vouch for: those nobody saw for a week, and
 * at once all those of a kind of board that was switched off.
 */
async function closeOldJobs(now: Date): Promise<void> {
  const { jobSources } = getConfig();
  const [on, off] = [true, false].map((isOn) =>
    JOB_BOARD_IDS.filter((id) => isOptionalBoard(id) && jobSources.includes(id) === isOn),
  );
  const closed = (await closeUnseen(on!, now, UNSEEN_DAYS)) + (await closeUnseen(off!, now, 0));
  if (closed > 0) await enqueueUnique(ROLES_CHANGED_JOB, {});
}

if (!registeredHandlers()[SCHEDULE_SYNC_JOB]) {
  registerJobHandler(SCHEDULE_SYNC_JOB, async () => {
    const start = Date.now();
    const resting = await loadRestingBoards(new Date(start), LARGE_BOARD);
    await queueReads(
      (await listBoardCompanies()).filter(({ id }) => !resting.has(id)),
      start,
    );
    await enqueueUnique(SCHEDULE_SYNC_JOB, {}, { runAt: new Date(start + syncEveryMs()) });
    // For a worker that stopped between saving a change and saying so.
    if (await firstUnannouncedChange(ROLES_CHANGED_JOB)) await lookAtRound();
    await forgetOldSyncs(new Date(start), SYNC_COMPANY_JOB);
    await closeOldJobs(new Date(start));
  });
}

const syncCompany: JobHandler = async (payload, job) => {
  const { companyId } = syncPayload.parse(payload);
  const result = await syncCompanyRoles(companyId, { signal: job.signal });
  if (result.changed) await lookAtRound();
  await queueCompanyLogo(companyId);
  if (result.hasMore) {
    const [company] = (await listBoardCompanies()).filter((one) => one.id === companyId);
    const kind = company ? syncJobFor(company.provider) : SYNC_COMPANY_JOB;
    await enqueueUnique(kind, { companyId }, { runAt: new Date(Date.now() + GO_ON_MS) });
  }
};

if (!registeredHandlers()[SYNC_COMPANY_JOB]) {
  // The kind without a board system is what older versions queued.
  registerJobHandler(SYNC_COMPANY_JOB, syncCompany, { timeoutMs: LONG_SYNC_TIMEOUT_MS });
  for (const provider of JOB_BOARD_IDS) {
    const timeoutMs = isOptionalBoard(provider) ? LONG_SYNC_TIMEOUT_MS : SYNC_TIMEOUT_MS;
    registerJobHandler(syncJobFor(provider), syncCompany, { timeoutMs });
  }
}

if (!registeredHandlers()[ROUND_DONE_JOB]) {
  /** Matches are worked out once for a whole round, when its last board has been read. */
  registerJobHandler(ROUND_DONE_JOB, async () => {
    const since = await firstUnannouncedChange(ROLES_CHANGED_JOB);
    if (!since) return;
    const isLate = Date.now() - since.getTime() > LONGEST_WAIT_MS;
    if (!isLate && (await isRoundRunning(SYNC_COMPANY_JOB))) await lookAtRound();
    else await enqueueUnique(ROLES_CHANGED_JOB, {});
  });
}

/**
 * Make sure there are companies to read and the scheduler is booked. Called when the worker
 * starts, so a new server fills its own job list. Does nothing unless the real job boards
 * are switched on, so a worker running on stand-ins never syncs.
 */
export async function ensureSyncScheduled(jobFeed: 'fake' | 'live' | 'off'): Promise<boolean> {
  if (jobFeed !== 'live') return false;
  await addMissingCuratedCompanies();
  await closeOldJobs(new Date());
  if ((await enqueueUnique(SCHEDULE_SYNC_JOB, {})) !== null) return true;
  // Booked by an earlier start, perhaps when boards were read less often.
  const now = Date.now();
  await bringScheduleForward(SCHEDULE_SYNC_JOB, new Date(now + syncEveryMs()));
  // An employer that is new does not wait for that round.
  if (!(await isRoundDue(SCHEDULE_SYNC_JOB, new Date(now + ROUND_LOOK_MS)))) {
    const read = await loadReadSince(new Date(now - UNREAD_MS));
    await queueReads(
      (await listBoardCompanies()).filter(({ id }) => !read.has(id)),
      now,
    );
  }
  return false;
}
