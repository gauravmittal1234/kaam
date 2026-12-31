/**
 * The profile module's public surface. Other modules import from here only.
 *
 * `getConfirmedProfile` and `getPreferences` never carry pay. `getOwnPay` is for
 * serving the candidate themself: see ./private-pay.ts before using it.
 */
export { getPreferences, saveFormFacts, savePreferences } from './preferences';
export { getFormYears, getYearsChoice, saveFormYears, type FormYears } from './years';
export {
  compareWithOwnMinimum,
  getExpectedPay,
  getOwnPay,
  hasOwnMinimum,
  setFormPay,
} from './private-pay';
export {
  draftSources,
  draftToInput,
  getConfirmedProfile,
  getConfirmedResumeText,
  listConfirmedCandidateIds,
  profileToForm,
  saveCheckProgress,
  saveProfile,
} from './profile';
export { MAX_LINKEDIN_BYTES, MAX_LINKEDIN_FILES } from './linkedin';
export {
  PARSE_RESUME_JOB,
  discardPendingResume,
  getOnboardingState,
  isResumeReadingOn,
  readPendingResumeText,
  readResumeFile,
  submitLinkedInExport,
  submitResumeFile,
  retryResume,
  submitResumeText,
  type OnboardingState,
} from './resume';
export {
  COMPANY_SIZE_BANDS,
  FUNDING_STAGES,
  INDUSTRIES,
  LIMITS,
  NOTICE_PERIOD_DAYS,
  type ConfirmedProfile,
  type OwnPay,
  type Preferences,
  type PreferencesInput,
  type ProfileInput,
  type Provenance,
  type ResumeDraft,
  type VoiceIntroSummary,
} from './types';
export {
  VOICE_CONTENT_TYPES,
  audioKindOf,
  deleteVoiceIntro,
  getVoiceIntro,
  readVoiceIntro,
  saveVoiceIntro,
} from './voice';
