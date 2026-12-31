/**
 * Being found and being invited. A candidate chooses to be found; hiring teams search those
 * people without learning who they are, and invite them to talk; a yes opens the names and the
 * talk. Other modules and routes import from here only.
 *
 * Rules that hold everywhere in this module:
 * - people are read on the hiring side only through `gate.ts`, which leaves out whoever turned it
 *   off, works at the company or hides from it, and only as the card `card.ts` makes;
 * - every hiring-side function takes a `HiringActor`, and every candidate-side one the candidate's
 *   own id; neither takes a company or a person from the browser.
 */
export {
  blockCompany,
  getFinding,
  setFinding,
  setNoticeShown,
  unblockCompany,
  type Finding,
} from './finding';
export {
  findPeople,
  isPersonKey,
  listSearchRoles,
  openPerson,
  peopleFiltersFrom,
  type FoundCard,
  type PeopleList,
} from './search';
export {
  answerInvitation,
  countInvitesLeft,
  getOwnInvitation,
  getSentInvitation,
  invitePerson,
  listOwnInvitations,
  countInvitedUnread,
  findInvited,
  listSentInvitations,
  markInvitationSeen,
  reportInvitation,
  sendInvitedMessage,
  sendTeamMessage,
  withdrawInvitation,
  type InvitationMessage,
  type OwnInvitation,
  type SentInvitation,
  type SentInvitationDetail,
} from './invitations';
export { invitationReportsQueue, listInvitationReports, settleInvitationReport } from './staff';
export { isFiltered, NO_FILTERS, peopleHref, type PeopleFilters } from './filters';
export * from './types';
