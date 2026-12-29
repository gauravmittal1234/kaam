import { NOTE_MAX, type Topic } from './constants';

/**
 * Questions to start from, for each topic an insider offers. None asks for a referral, for
 * interview questions or for anything an employer keeps to itself.
 */
export const STARTERS: Record<Topic, readonly [string, string, string]> = {
  team: [
    'How does the team decide what to work on next?',
    'What does a normal week look like?',
    'Which teams do you work with most?',
  ],
  role: [
    'What fills most of the day in this role?',
    'What does a good first three months look like?',
    'What surprised you after you joined?',
  ],
  interview_process: [
    'How many rounds are there, and who is in them?',
    'How long does it usually take from first call to answer?',
    'What do people tend to prepare too little?',
  ],
  career: [
    'How do people move up, or sideways, there?',
    'Who do you learn the most from?',
    'Do people move there from a background like mine?',
  ],
  profile_review: [
    'What stands out in my profile for this kind of role?',
    'What is unclear, or missing?',
    'Which part of my work should I talk about first?',
  ],
  practice: [
    'Can I tell you about one project, and you stop me where it gets vague?',
    'Where did I lose you?',
    'What would you have asked next?',
  ],
};

const lines = (note: string) => note.split('\n');

export const hasQuestion = (note: string, question: string): boolean =>
  lines(note).some((line) => line.trim() === question);

/** Puts a question on a line of its own, or takes it out again. Never past what a note can hold. */
export function toggleQuestion(note: string, question: string): string {
  if (hasQuestion(note, question)) {
    return lines(note)
      .filter((line) => line.trim() !== question)
      .join('\n')
      .trim();
  }
  const next = note.trim() ? `${note.trimEnd()}\n${question}` : question;
  return next.length > NOTE_MAX ? note : next;
}
