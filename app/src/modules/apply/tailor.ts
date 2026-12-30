import { z } from 'zod';
import { isRightPlace, isSameFact, Known, profileText, type ResumeSource } from '@/modules/resumes';
import type { Change } from './types';

/**
 * The resume for one job. The AI may only choose an order and other words: what it says is held
 * against the confirmed profile line by line, and a line that says more, or less, stays as the
 * person wrote it. No line, job or skill is ever added or lost.
 */

export const answerSchema = z.object({
  summary: z.string(),
  lines: z.array(z.object({ from: z.string(), text: z.string() })).max(60),
  skills: z.array(z.string()).max(80),
  why: z.string(),
});
export type Answer = z.infer<typeof answerSchema>;

export const WHY_MAX = 600;

export const clean = (text: string) =>
  text
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
const sentences = (text: string) =>
  clean(text)
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)
    .filter(Boolean);

/** `job` may be named, but proves nothing about the person. */
export function keepTrueSentences(
  text: string,
  source: ResumeSource,
  job: { title: string; company: string },
): string {
  const known = new Known(profileText(source), source.skills, `${job.title}\n${job.company}`);
  return sentences(text)
    .filter((one) => known.holds(one) && isRightPlace(one, source))
    .join(' ');
}

/** The skills the post names, in its order, and then the others in theirs. */
export function skillsFirst(skills: string[], wanted: string[]): string[] {
  const own = new Map(skills.map((skill) => [skill.toLowerCase(), skill]));
  const asked = wanted.flatMap((skill) => own.get(skill.toLowerCase()) ?? []);
  return [...new Set([...asked, ...skills])];
}

export function tailor(
  source: ResumeSource,
  answer: Answer,
  job: { title: string; company: string },
): { resume: ResumeSource; changes: Change[]; why: string } {
  const changes: Change[] = [];

  // The first line of a job may move up for this post; which lines there are does not change.
  const experience = source.experience.map((one, at) => {
    const order: number[] = [];
    const words = new Map<number, string>();
    for (const line of answer.lines) {
      const [jobAt, lineAt] = line.from.split('.').map(Number);
      const original = jobAt === at && lineAt !== undefined ? one.highlights[lineAt] : undefined;
      if (original === undefined || lineAt === undefined || order.includes(lineAt)) continue;
      order.push(lineAt);
      const text = clean(line.text);
      const isKept =
        text.length >= Math.min(20, original.length * 0.5) &&
        text.length <= Math.max(220, original.length * 1.5) &&
        isSameFact(text, original, source);
      if (isKept) words.set(lineAt, text);
    }
    one.highlights.forEach((_, index) => {
      if (!order.includes(index)) order.push(index);
    });
    return {
      ...one,
      highlights: order.map((index) => {
        const before = one.highlights[index]!;
        const after = words.get(index) ?? before;
        if (clean(before) !== after && words.has(index)) {
          changes.push({ where: one.company, before, after });
        }
        return after;
      }),
    };
  });

  const written = keepTrueSentences(answer.summary, source, job);
  const summary = written.length >= 60 && written.length <= 700 ? written : source.summary;
  if (summary !== source.summary && summary) {
    changes.unshift({ where: 'Summary', before: source.summary ?? '', after: summary });
  }

  const skills = skillsFirst(source.skills, answer.skills);
  if (skills.slice(0, 6).join() !== source.skills.slice(0, 6).join()) {
    changes.push({
      where: 'Skills, first ones',
      before: source.skills.slice(0, 6).join(', '),
      after: skills.slice(0, 6).join(', '),
    });
  }
  const why = keepTrueSentences(answer.why, source, job).slice(0, WHY_MAX);
  return { resume: { ...source, summary, experience, skills }, changes, why };
}
