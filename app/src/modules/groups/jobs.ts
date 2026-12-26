import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { registerStaffQueue } from '@/modules/staff';
import { sendGroupDigests } from './digest';
import { repairOwnerlessGroups } from './groups';
import { GROUPS_DIGEST_JOB, GROUPS_UPKEEP_JOB } from './index';
import { purgeRemovedContent } from './safety';
import { groupReportsQueue } from './staff';

/** Staff are told when something waits here (see `@/modules/staff`). */
registerStaffQueue(groupReportsQueue);

/**
 * Background work for groups. Imported once by the worker. Each is safe to run twice.
 * The worker books them on timers (see worker/main.ts): the activity email, and the
 * upkeep run that blanks removed text after 180 days and gives ownerless groups an owner.
 */

if (!registeredHandlers()[GROUPS_DIGEST_JOB]) {
  registerJobHandler(GROUPS_DIGEST_JOB, async () => void (await sendGroupDigests()), {
    timeoutMs: 120_000,
  });
}
if (!registeredHandlers()[GROUPS_UPKEEP_JOB]) {
  registerJobHandler(
    GROUPS_UPKEEP_JOB,
    async () => {
      await purgeRemovedContent();
      await repairOwnerlessGroups();
    },
    { timeoutMs: 120_000 },
  );
}
