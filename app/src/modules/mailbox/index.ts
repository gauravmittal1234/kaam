/**
 * A candidate's connected Gmail: connecting, the tokens behind it, and disconnecting.
 * Imports neither the port registry nor outreach: both import this.
 */
export { disconnectMailbox, finishConnect, getMailbox, startConnect } from './connect';
export type { ConnectResult } from './connect';
export { accessTokenFor, markRefused, type AccessOptions } from './tokens';
export { holdConnected } from './queries';
export * from './types';
