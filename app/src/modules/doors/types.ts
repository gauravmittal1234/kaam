import type { ResumeAccent } from '@/modules/resumes/types';

/** The same pitch, in the shape of each place it can go. Safe to import from client components. */

export const DOORS = ['note', 'message', 'whatsapp', 'letter', 'form'] as const;
export type Door = (typeof DOORS)[number];

export const DOOR_LABEL: Record<Door, string> = {
  note: 'LinkedIn note',
  message: 'LinkedIn message',
  whatsapp: 'WhatsApp',
  letter: 'Cover letter',
  form: 'Application form',
};
export const DOOR_ABOUT: Record<Door, string> = {
  note: 'Goes with a request to connect',
  message: 'To somebody you are connected to',
  whatsapp: 'To a number you have',
  letter: 'As a PDF or a Word file',
  form: 'Answers to paste, one by one',
};
/** The texts that are one text. The form has several. */
export const TEXT_DOORS = ['note', 'message', 'whatsapp', 'letter'] as const;
export type TextDoor = (typeof TEXT_DOORS)[number];

/** `limit` is the place's own; `good` is what still gets read. */
export const LENGTH: Record<TextDoor, { limit: number; good: number }> = {
  note: { limit: 300, good: 300 },
  message: { limit: 1900, good: 700 },
  whatsapp: { limit: 1500, good: 450 },
  letter: { limit: 5000, good: 2200 },
};
export const FORM_LIMIT = 2000;

export const FORM_QUESTIONS = ['why_us', 'why_you', 'project', 'notice', 'pay', 'links'] as const;
export type FormQuestion = (typeof FORM_QUESTIONS)[number];
export const FORM_LABEL: Record<FormQuestion, string> = {
  why_us: 'Why do you want to work here?',
  why_you: 'Why are you right for this role?',
  project: 'Tell us about a project you are proud of',
  notice: 'What is your notice period?',
  pay: 'What pay do you expect?',
  links: 'Links to your work',
};
/** What to do when nothing could be written from their facts. */
export const FORM_EMPTY: Record<FormQuestion, string> = {
  why_us: 'Your pitch says nothing checked about the company yet. Write a line of your own.',
  why_you: 'Nothing in your pitch is backed by your resume yet. Write a line of your own.',
  project: 'Add what you did in your latest job to your profile, and it shows here.',
  notice: 'Add your notice period in Preferences, and it shows here.',
  pay: 'Your choice. Pick a line below or write your own.',
  links: 'Add links in the contact line of your resume, and they show here.',
};
/** Never a figure of ours: what they expect is theirs to say. */
export const PAY_LINES = [
  'Open to discuss, depending on the whole offer.',
  'I would like to hear the range for this role first.',
] as const;

export const SHORTEN_PER_DAY = 10;

export type StoredDoor = TextDoor | `form:${FormQuestion}`;
export const isStoredDoor = (door: string): door is StoredDoor =>
  (TEXT_DOORS as readonly string[]).includes(door) ||
  (door.startsWith('form:') && (FORM_QUESTIONS as readonly string[]).includes(door.slice(5)));

export interface DoorText {
  /** Made by rule from the checked pitch. */
  made: string;
  /** Theirs, or the shorter one they asked for. Null: they left it as it was made. */
  own: string | null;
}
export interface DoorsView {
  pitchId: number;
  roleTitle: string;
  companyName: string;
  candidateName: string;
  toFirstName: string | null;
  texts: Record<StoredDoor, DoorText>;
  /** Sentences of the pitch that were left out because nothing backs them yet. */
  leftOut: number;
  contact: string[];
  /** The colour and the letters of their resume. */
  look: { accent: ResumeAccent; isSerif: boolean };
  /** They, or Rolish, sent it already: it is not marked again. */
  isSent: boolean;
  shortensLeft: number;
}
