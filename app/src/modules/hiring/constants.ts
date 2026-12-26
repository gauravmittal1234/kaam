/** Fixed lists for the hiring side. No imports: safe in the browser and in the schema. */

export const WORK_MODES = ['remote', 'hybrid', 'onsite'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const APPLY_METHODS = ['kaam', 'link'] as const;
export type ApplyMethod = (typeof APPLY_METHODS)[number];

export const APPLICATION_STAGES = [
  'new',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'not_moving_forward',
] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export const APPLICATION_SOURCES = ['pitch_email', 'kaam_apply'] as const;
export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export type MessageSide = 'hiring' | 'candidate';
