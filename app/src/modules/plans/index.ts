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
  wasCounted,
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
  getOpenPurchase,
  heardOfPayment,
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
export {
  acceptFounding,
  countPlacesLeft,
  isFoundingOpen,
  END_REASONS,
  endFounding,
  getFoundingOffer,
  listFounding,
  loadReplies,
  setFoundingNaming,
  type EndReason,
  type FoundingOffer,
  type FoundingPlace,
  type FoundingRow,
  type Replies,
} from './founding';
export { listMade, type Made } from './made';
export { addWish, countWishes, listWishes } from './wishes';
export { getUpgrade, type Upgrade } from './upgrade';
export { choosePath, workAt } from './plans';
export { fixPassPayment } from './upkeep';
export { loadPlanLine } from './plan-line';
export { isRefundSent, loadPlanPage, type PlanPage } from './page';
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
