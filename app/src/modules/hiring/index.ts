/**
 * The hiring side: a hiring user's account and work-email check, the roles a company
 * posts on Rolish, the applications that reach it, the pipeline, private notes and the
 * message thread per application. Other modules and routes import from here only.
 *
 * Two rules hold everywhere in this module:
 * - every function that reads or changes a company's data takes a `HiringActor`, which
 *   only `assertVerifiedHiring` / `requireVerifiedHiring` can make;
 * - nothing here reads a candidate's pay, preferences, matches, groups or tracker. The
 *   hiring side is given what the candidate sent, and that is all.
 */
export { findForCompany, type Found } from './find';
export { getSharedRole, type SharedRole } from './shared-role';
export { splitPosted } from './posted-text';
export { areAlertsOn, HIRING_ALERTS_EVERY_MS, HIRING_ALERTS_JOB, setAlertsOn } from './alerts';
export { assertVerifiedHiring, VERIFY_FIRST, type HiringActor } from './access';
export {
  getHiringPageActor,
  requireVerifiedHiring,
  requireVerifiedHiringPage,
  VERIFY_PATH,
} from './session';
export {
  canReceiveOnRolish,
  confirmBySignIn,
  confirmWorkEmailCode,
  getHiringAccount,
  lapseWorkEmails,
  leaveCompany,
  letPersonBack,
  listCompanyPeople,
  listTeam,
  markCompanyReviewed,
  removeCompanyPerson,
  requestWorkEmailCode,
  saveHiringProfile,
  type HiringAccount,
  type TeamMember,
} from './verify';
export {
  letColleagueBack,
  listRemovedColleagues,
  removeColleague,
  type RemovedColleague,
} from './team';
export {
  findCompanyForEmail,
  forgetCandidateWorkEmails,
  INVALID_CODE,
  issueWorkEmailCode,
  listHiringWorkEmails,
  parseWorkEmail,
  parseWorkEmailCode,
  pendingWorkEmailCode,
  redeemWorkEmailCode,
  withWorkEmailLock,
} from './work-email';
export { formerlyText, loadLastApproved } from './former-names';
export { inTransaction, isWorkEmailTaken, lockKey } from './queries';
export { WORK_EMAIL_RECHECK_DAYS } from './types';
export {
  domainAndParents,
  domainBelongsTo,
  domainOfEmail,
  isPersonalOrDisposable,
  registrableDomain,
} from './domains';
export {
  companiesQueue,
  getCompanyStanding,
  HELD_DECISIONS,
  heldCompaniesQueue,
  listCompaniesToReview,
  listDoubtfulDomains,
  listRolesForStaff,
  resolveHeldCompany,
  type HeldDecision,
} from './review';
export {
  getCompanyRole,
  getPostedRoleInfo,
  listArrivals,
  listCompanyRoles,
  postRole,
  setRoleOpen,
  updatePostedRole,
  type CompanyRoleDetail,
  type CompanyRoleSummary,
  type RoleInput,
} from './roles';
export {
  applyThroughRolish,
  createApplicationForSentPitch,
  getApplyPreview,
  HIRING_INTAKE_JOB,
  runIntakeSweep,
  type ApplyPreview,
} from './intake';
export {
  addNote,
  changeNote,
  getApplication,
  listRoleApplications,
  markHiringThreadSeen,
  moveStage,
  readApplicationResume,
  readApplicationVoice,
  sendHiringMessage,
  undoStageMove,
  type StageMove,
  type ApplicationDetail,
  type ApplicationSummary,
  type NoteView,
  type ThreadMessage,
} from './applications';
export {
  countApplicantsThat,
  countHiringWaiting,
  getHiringHome,
  listApplicants,
  listConversations,
  type Applicant,
  type ApplicantList,
  type AttentionItem,
  type Conversation,
  type HiringHome,
  type Need,
} from './inbox';
export { byName, narrowingFrom, searchWords } from './narrow';
export { hasWordStarting } from './word-start';
export { nextMove } from './next-move';
export {
  dismissHiringAnswer,
  getHiringAttention,
  getLastShared,
  getOwnApplicationForPitch,
  getOwnThread,
  listOwnApplications,
  listOwnStages,
  mapAppliedPitches,
  markStageSeen,
  markThreadSeen,
  sendCandidateMessage,
  threadsOf,
  type AppliedPitch,
  type OwnApplication,
  type OwnStages,
  type OwnThread,
  type OwnThreadItem,
} from './candidate';
export { notifyCandidateOfApplication, notifyHiringTeam } from './notify';
export { hasOpenInterviews } from './application-queries';
export {
  callOffInterviews,
  COMPANY_MAY_ACT,
  moveStageForward,
  openReplies,
  withCompanyApplication,
  withReviewedCompany,
  withOwnApplication,
  type CalledOff,
  type SharedApplication,
} from './together';
export { COMPANY_ON_HOLD, mayReadApplicants } from './standing';
export * from './types';
export { addCompanyWebsite, saveCompanyFacts } from './website';
export { loadRoleQuestions, type AnswerView, type RoleQuestion } from './questions';
export {
  getRoleCriteria,
  getScorecards,
  listScorecards,
  saveScorecard,
  setRoleCriteria,
  type Criterion,
  type RoleCriteria,
  type Scorecard,
  type ScorecardDesk,
} from './scorecards';
export { getComparison, type Comparison } from './compare';
export { compareHref, comparedFrom } from './compare-rules';
