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
  requestSend,
  runSend,
} from './send';
export * from './types';
export {
  OUTREACH_STAGES,
  REPLY_CATEGORIES,
  type EventKind,
  type MessageKind,
  type MessageStatus,
  type OutreachStage,
  type ReplyCategory,
} from './constants';
