/**
 * What the staff desk may do with the pages people put on the web: find one by its address, take
 * it down, allow it again. Its own small door, so that the desk is never given the module that
 * holds people's documents.
 */
export {
  allowPublicPage,
  BLOCK_REASON_LABEL,
  BLOCK_REASONS,
  blockPublicPage,
  findPublicPage,
  listPagesTakenDown,
  pageAddressUrl,
  type StaffPage,
} from '@/modules/resumes';
