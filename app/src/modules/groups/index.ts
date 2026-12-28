/**
 * Groups: candidates share with each other. Text and links only.
 *
 * BINDING RULE: hiring teams cannot see candidate groups. Only candidate-side code may
 * import this module; every function reads the caller's account kind and refuses a
 * hiring account (`hiring-wall.test.ts`, and the guard in `modules/hiring/pay-guard.test.ts`).
 */
export * from './constants';
export { canModerate } from './access';
export { sendGroupDigests } from './digest';

/** Job kinds. The handlers are registered in ./jobs.ts. */
export const GROUPS_DIGEST_JOB = 'groups.digest';
export const GROUPS_UPKEEP_JOB = 'groups.upkeep';
export {
  blockMember,
  countOpenGroups,
  createGroup,
  createInvite,
  createParty,
  getGroup,
  getGroupProfile,
  joinOpenGroup,
  joinWithInvite,
  leaveGroup,
  listInvites,
  listMembers,
  listMyGroups,
  listOpenGroups,
  previewInvite,
  removeMember,
  repairOwnerlessGroups,
  revokeInvite,
  setGroupProfile,
  setMemberRole,
  transferOwnership,
  unblockMember,
  updateGroup,
  type GroupProfile,
  type GroupView,
  type InvitePreview,
  type InviteView,
  type NewInvite,
  type OpenGroupList,
} from './groups';
export {
  askToRead,
  getParty,
  listPagesToShare,
  readPage,
  setCountShown,
  stopReading,
  type PageToRead,
  type PageToShare,
  type PartyMember,
  type PartyView,
  type SharedPage,
} from './party';
export {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  editPost,
  getPost,
  listFeed,
  listRecentPosts,
  markGroupRead,
  type CommentView,
  type PostDetail,
  type PostPage,
  type PostView,
  type SharedRole,
} from './posts';
export type { MemberListRow, MyGroupRow } from './queries';
export {
  acknowledgeReport,
  listGroupReports,
  listReportQueue,
  platformDismissReport,
  platformRemoveMember,
  platformTakedown,
  purgeRemovedContent,
  removeComment,
  removePost,
  reportContent,
  resolveReport,
  type GroupReportView,
  type TakedownInput,
} from './safety';
// For staff tools only. They check no user: see `staff.ts`.
export { getReportForStaff, groupReportsQueue, sendReportReceipt } from './staff';
export type { StaffReportRow } from './safety-queries';
export {
  cleanText,
  defaultDisplayName,
  findSensitivePatterns,
  linkify,
  type TextPart,
} from './text';
