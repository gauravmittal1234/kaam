/**
 * Outreach: sending an approved pitch, follow-ups, replies, the tracker, messages, the
 * public pitch page, and the LinkedIn and WhatsApp hand-offs. Other modules and routes
 * import from here only.
 */
export {
  assertMailReady,
  linkLine,
  mailState,
  OUTREACH_SEND_JOB,
  PAGE_LINK_LEAD,
  pageUrl,
  approveAndSend,
  requestSend,
  runSend,
  tooSoonFor,
  whenEachCanGo,
} from './send';
export { getFollowUpBrief, getReplyBrief, saveOwnFollowUp, saveOwnReply } from './own';
export {
  approveAndSendReply,
  approveDraft,
  cancelFollowUps,
  discardDraft,
  OUTREACH_DRAFT_JOB,
  requestDraft,
  runDraft,
  saveDraft,
  saveReplyDraft,
  sendDraft,
} from './drafts';
export { disconnectOwnMailbox } from './disconnect';
export { SETTLE_ANSWERS, settleSend, type SettleAnswer, type SettleResult } from './settle';
export {
  checkApplied,
  discardPitch,
  markApplied,
  markSelfSent,
  undoApplied,
  undoSelfSent,
} from './self-sent';
export { listAppliedRoleIds, listSentApplications, type SentApplication } from './sent';
export { runReconnectNotice } from './reconnect';
export { checkReplies, followStage, setReplyCategory, setStage } from './replies';
export {
  dismissAnswer,
  getAttention,
  getConversation,
  getFunnel,
  getTrackerPitch,
  listConversations,
  listCurrentApplications,
  listTracker,
  markConversationSeen,
  type TrackerFilters,
} from './tracker';
export {
  CHANNELS,
  getPublicPage,
  looksAutomated,
  readPageVoice,
  recordChannelOpened,
  recordPageView,
  setPageEnabled,
  type Channel,
} from './page';
export { OUTREACH_CHECK_JOB, OUTREACH_TICK_JOB, queueReplyCheckForThread, runTick } from './tick';
export { sameApplication, type ApplicationChoice } from './application-choice';
export * from './types';
export {
  EVENT_KINDS,
  MANUAL_STAGES,
  OUTREACH_STAGES,
  REPLY_CATEGORIES,
  type EventKind,
  type MessageKind,
  type MessageStatus,
  type OutreachStage,
  type ReplyCategory,
} from './constants';
