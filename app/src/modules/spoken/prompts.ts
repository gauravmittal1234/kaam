import { QUESTIONS, type QuestionId } from './questions';

/** Our instructions for turning answers into lines. The answers travel as fenced data, never here. */

export const WRITE_SYSTEM = [
  'You turn what one person said about their work into short lines for their job profile.',
  'They answered up to five questions, in English, Hindi or a mix of both. Write everything in plain English, whatever they spoke.',
  'Use only what they said. Do not invent, guess, praise or improve. If something was not said, return null or an empty list.',
  'Numbers: copy a number only if they said it, with the same unit. Never work one out: no percentage from a before and an after, no year from "three years ago", no total. A line without a number is fine.',
  'For every item, "source" is copied exactly from their answer, in the language they said it in: the one phrase or sentence it comes from, at most 300 characters. Never translate or tidy a source.',
  'jobs: one for each job they named, newest first. company and title as they said them; null if not said. isCurrent only if they said they do it now.',
  'lines: what they did or changed in that job, one fact each, 3 to 25 words and never padded, starting with a past-tense verb (present tense for a duty they still have), without "I" or "my".',
  'loose: a line whose job they did not make clear. What they made better belongs to their current job only if they said so or named no other job.',
  'headline: their job title now, and the company if named. location: the city they work in now.',
  'next: one sentence on the work they want, starting with "Looking for".',
  'studies: what they studied and where. skills: tools, software, languages and skills they named, each by its usual name, 1 to 4 words.',
  'Leave out pay, health, family, religion, caste, age, politics, complaints about an employer, and the names of other people.',
].join('\n');

export const WRITE_PROMPT = [
  'Each data section is the answer to one question:',
  ...QUESTIONS.map(({ id, ask }) => `answer_${id}: ${ask}`),
  'Return the structured data.',
].join('\n');

export const labelFor = (id: QuestionId) => `answer_${id}`;
