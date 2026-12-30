/**
 * A candidate's connected Gmail: connecting, the tokens behind it, and disconnecting.
 * Imports neither the port registry nor outreach: both import this.
 */
export {
  disconnectMailbox,
  finishConnect,
  getMailbox,
  mayConnectGmail,
  startConnect,
} from './connect';
export type { ConnectResult } from './connect';
export { accessTokenFor, MAILBOX_ENDED_JOB, markRefused, type AccessOptions } from './tokens';
export { claimEndedNotice, holdConnected, releaseEndedNotice } from './queries';
export * from './types';
