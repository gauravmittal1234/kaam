/**
 * The early-access list behind the form on the public website. Nobody is on it until they
 * have pressed the button on the page their email opens, and leaving deletes the entry.
 *
 * What the person is told is `notice.json`, a DRAFT. How the site calls this:
 * `src/app/api/waitlist`. The mails are sent by the worker (`./jobs.ts`).
 */
export {
  currentNotice,
  KIND_LABEL,
  MAX_INVITES,
  WAITLIST_MAIL_JOB,
  WAITLIST_UPKEEP_JOB,
} from './constants';
export { askForInvite, inviteNotice, isInviteRequestOn } from './invite';
export { askToLeave, joinWaitlist, sendWaitlistMail } from './join';
export {
  confirmEntry,
  leaveWaitlist,
  readConfirmLink,
  readLeaveLink,
  runWaitlistUpkeep,
} from './links';
export { WAITLIST_KINDS, type WaitlistKind } from './queries';
export type { Notice } from './notice';
// For the staff desk only. They check no user: see `staff.ts`.
export {
  deleteWaitlistByEmail,
  deleteWaitlistEntry,
  exportWaitlist,
  inviteFromWaitlist,
  listWaitlist,
  waitlistQueue,
  type WaitlistEntry,
} from './staff';
