/**
 * Network: a candidate's own LinkedIn connections, read from the export file they
 * upload. Rolish never signs in to, reads or calls LinkedIn.
 *
 * Connections are other people's personal data. Only candidate-side code may import
 * this module, and every function takes the caller's own user id (`privacy.test.ts`
 * fails if hiring-side or public code imports it).
 */
export {
  AI_SORTS_PER_DAY,
  BULK_COMPANY_MAX,
  CONNECTION_IMPORTS_PER_DAY,
  CONNECTIONS_PAGE_SIZE,
  KNOWN_PEOPLE_SHOWN,
  MAX_CONNECTION_ROWS,
  MAX_CONNECTIONS_FILE_BYTES,
  ROLE_GROUP_LABEL,
  ROLE_GROUPS,
  type ImportFormat,
  type RoleGroup,
} from './constants';
export { safeLinkedInUrl } from './linkedin';
export { connectionMessage } from './message';
export { toCsvCell } from './parse';
export {
  deleteAllConnections,
  deleteConnection,
  findConnectionByAddress,
  getConnection,
  getNetworkOverview,
  importConnections,
  isAiSortingOn,
  isSameCompany,
  listConnections,
  listConnectionsAtCompany,
  recordLinkedInOpened,
  savePersonByAddress,
  setConnectionCompany,
  setConnectionRoleGroup,
  sortRoleGroupsWithAi,
  type ConnectionFilter,
  type ConnectionList,
  type ConnectionView,
  type ImportSummary,
  type KnownPeople,
  type NetworkOverview,
} from './service';
