/**
 * The interview notetaker: browsers a candidate has connected, recordings sent by the
 * extension, their transcripts and notes. A candidate's own, and nobody else's: see
 * `access.ts` and `wall.test.ts`. Other code imports from here only.
 */
export { isNotetakerOn, isRecorderOut, NOTETAKER_OFF, recorderStoreUrl } from './access';
export { checkEmployer, listInterviews } from './interviews';
export { createPairingCode, listBrowsers, removeBrowser, type PairedBrowser } from './pairing';
export { deleteAllForUser, deleteNotes } from './sessions';
export { NOTETAKER_SUMMARY_JOB, NOTETAKER_TRANSCRIBE_JOB, NOTETAKER_UPKEEP_JOB } from './job-kinds';
export {
  draftThankYou,
  getNotes,
  hasNotesPlace,
  listNotes,
  retrySummary,
  type ConsentView,
  type NotesSummary,
  type NotesView,
} from './notes';
export type { PointInput, PointKind } from './queries';
export { formatClock, type GapReason, type Mark, type TranscriptEntry } from './transcript';
