/**
 * What the staff desk needs that belongs to no other module: the record of staff actions
 * and the alerts. It imports no other module: each one describes its own queue
 * (`StaffQueue`) and registers it from its `jobs.ts`, for the worker.
 *
 * Who is staff is `@/lib/auth/staff`; the screens are `src/app/(staff)`.
 */
export {
  findInsiders,
  listDailySpend,
  listStaffActions,
  listStaffActors,
  recordOpened,
  runStaffAction,
  type FoundInsider,
  type StaffActionEntry,
  type StaffActionRow,
} from './actions';
export { runStaffAlerts } from './alerts';
export { registerStaffQueue, type StaffClock, type StaffQueue, type StaffQueueItem } from './queue';

/** Job kind. The handler is registered in ./jobs.ts. */
export const STAFF_ALERTS_JOB = 'staff.alerts';
