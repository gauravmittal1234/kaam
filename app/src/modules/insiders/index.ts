/**
 * Insider sessions: a candidate books a paid conversation with someone who works at a
 * company. Other modules and screens import from here (client components may also import
 * `constants`, `policy` and `schedule`, which read nothing).
 *
 * FOR CANDIDATES ONLY. No hiring-side code may import this module, and every function that
 * takes a user refuses a hiring account. See `access.ts` and `wall.test.ts`.
 */
export {
  getPayoutBalance,
  getSessionNote,
  giveFeedback,
  reportProblem,
  saveSessionNote,
  type PayoutBalance,
} from './after';
export {
  getEarnings,
  getStatement,
  type Earnings,
  type PayoutView,
  type Statement,
  type StatementLine,
} from './earnings';
export { payoutsMode, removePayoutDetails, savePayoutDetails, type PayoutBlock } from './payouts';
export {
  bookingMode,
  holdSlot,
  isBookingOn,
  payForSession,
  paymentsMode,
  releaseHold,
} from './booking';
export {
  acceptPaymentNotice,
  finishReturn,
  PAYMENT_RESULTS,
  type PaymentResult,
} from './payment-news';
export {
  countInsidersAt,
  getInsider,
  listInsiders,
  type InsiderCard,
  type InsiderDetail,
  type InsiderFilters,
} from './browse';
export {
  confirmInsiderWorkCode,
  getOwnInsider,
  requestInsiderWorkCode,
  saveAvailability,
  saveInsiderProfile,
  setPaused,
  stopBeingInsider,
  type OwnInsider,
} from './profile';
export {
  askToMove,
  cancelSession,
  getSession,
  hasComingBooking,
  hasInsiderPlace,
  listSessions,
  moveSession,
  objectToAbsence,
  sayAbsent,
  setMeetingLink,
  type SessionDetail,
  type SessionView,
} from './sessions';
// For staff tools only. They check no user: see `staff.ts`.
export { listOwed, listPayouts, type OwedView, type StaffPayout } from './earnings';
export { fixPayout, markPayoutSentByHand, payInsiderNow } from './payouts';
export {
  adjustSession,
  findInsiders,
  getSessionForStaff,
  insiderReportsQueue,
  liftSuspension,
  listInsiderReports,
  listReportNames,
  listWaitingSessions,
  releaseHoldByStaff,
  resolveInsiderReport,
  settleSessionByStaff,
  suspendInsider,
  type InsiderReport,
  type ReportNames,
  waitingSessionsQueue,
  type StaffSessionView,
  type WaitingSession,
} from './staff';

/** Job kind. The handler is registered in ./jobs.ts. */
export const INSIDER_UPKEEP_JOB = 'insiders.upkeep';
