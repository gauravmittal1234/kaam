import type { StaffQueue } from '@/modules/staff';
import { isWaitingForRefund, listPassesForStaff } from './passes';

/**
 * Plans and passes: what is free each month, what a pass adds, and buying one. Everything is off
 * until the day in PLANS_OPEN_FROM. What is sold, and for how much: `plans.ts`.
 *
 * Another module needs one call: `takeOne(tx, owner, feature, reference)` inside the transaction
 * that makes the thing. This module imports none of them.
 */
export {
  arePlansOn,
  getAllowance,
  listAllowances,
  takeOne,
  whyNoneLeft,
  type Allowance,
  type Owner,
  type PassLeft,
} from './allowance';
export { giveGift, type GiftReason } from './gifts';
export {
  answerRefund,
  askForRefund,
  buyPass,
  checkPass,
  finishPassReturn,
  getPass,
  isOnSale,
  isWaitingForRefund,
  listPasses,
  listPassesForStaff,
  loadPass,
  lookAtPassLater,
  PASS_RESULTS,
  refundChoices,
  usedOfPass,
  type Buying,
  type PassResult,
  type PassRow,
  type RefundAnswer,
  type RefundChoices,
} from './passes';
export { loadPlanLine } from './plan-line';
export { formatRupees, lastDayOf, planName, testMark, testNote } from './words';

/** Job kind. The handler is registered in ./jobs.ts. */
export const PLANS_UPKEEP_JOB = 'plans.upkeep';

/** Shared with the alerts. */
export const passRefundsQueue: StaffQueue = {
  key: 'pass_refunds',
  label: 'Pass refunds to answer',
  quietMinutes: 30,
  load: async () =>
    (await listPassesForStaff({ limit: 500 })).filter(isWaitingForRefund).map((pass) => ({
      id: pass.id,
      ...(pass.refundAskedAt ? { since: pass.refundAskedAt } : {}),
      clocks: [],
    })),
};
