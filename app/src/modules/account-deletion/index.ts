/**
 * Delete my account. The account closes at once: signed out everywhere, and the address is
 * free to join again. The worker then erases what every module holds (see ./steps.ts).
 */
export { requestDeletionCode } from './confirm';
export { ACCOUNT_ERASE_JOB, ACCOUNT_UPKEEP_JOB, REGISTRATION_KEPT_DAYS } from './constants';
export { deleteAccount, isAccountOpen, listClosedAddresses } from './close';
export {
  registerAddressHold,
  registerEraseStep,
  runForPerson,
  runIn,
  type ClosedPerson,
} from './steps';
