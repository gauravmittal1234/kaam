/**
 * Connect-your-AI: Rolish as a remote MCP server for the candidate's own assistant, and
 * the sign-in that goes with it. An assistant can read the candidate's own records and
 * leave drafts. Nothing here can send. Routes and screens import from here only (client
 * components may import `constants`, which reads nothing).
 */
export { listAssistantDrafts } from './calls';
export { endAllConnections, listActivity, listConnections, removeConnection } from './connections';
export {
  handleRegister,
  handleRevoke,
  handleToken,
  resourceMetadata,
  serverMetadata,
} from './endpoints';
export {
  approveRequest,
  denyRequest,
  mcpResource,
  readRequest,
  type ConnectRequest,
} from './oauth';
export { handleMcp, isOnThisComputer, SWITCHED_OFF } from './server';
