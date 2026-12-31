import type { ResumeSource } from '@/modules/resumes';

/**
 * A resume made for one job, made safe for everybody to read: on a job site's profile recruiters
 * of other companies open it too. Every line that names the company goes, by rule and not by AI.
 * Where somebody worked or studied, and their skills, are facts of their own and stay.
 */

/** Words that companies put after their name, and people leave out. */
const TAIL =
  /[\s,]+(?:pvt|private|ltd|limited|inc|incorporated|llp|llc|plc|corp|corporation|co|company|gmbh|software|softwares|technology|technologies|tech|labs|solutions|services|systems|group|holdings|global|international|india|digital|ventures|enterprises)\.?$/i;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Lantern Labs Private Limited" is also "Lantern Labs" and "Lantern". */
export function namesOf(company: string): string[] {
  let name = company
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const names = [name];
  while (TAIL.test(name)) {
    name = name.replace(TAIL, '').trim();
    names.push(name);
  }
  return [...new Set(names)].filter((one) => one.length > 1);
}

function finder(company: string): (text: string) => boolean {
  const patterns = namesOf(company).flatMap((name) => {
    const words = name.split(/[\s-]+/).map(escape);
    const around = (inner: string, flags: string) =>
      new RegExp(`(?<![\\p{L}\\p{N}])${inner}(?![\\p{L}\\p{N}])`, flags);
    // "target of 22%" is not the company Target: one word counts only as a name is written.
    return words.length > 1
      ? [around(words.join('[\\s-]*'), 'iu')]
      : [
          around(`(?:${words[0]}|${escape(name.toUpperCase())})`, 'u'),
          around(`${words[0]}\\.(?:com|in|io|ai|co|app|org|net)`, 'iu'),
        ];
  });
  return (text) => patterns.some((pattern) => pattern.test(text));
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u);

export function forEveryone(
  resume: ResumeSource,
  company: string,
): { resume: ResumeSource; leftOut: string[] } {
  const names = finder(company);
  const leftOut: string[] = [];
  const keep = (line: string) => {
    if (!names(line)) return true;
    leftOut.push(line.trim());
    return false;
  };
  const headline = resume.headline && keep(resume.headline) ? resume.headline : null;
  const summary = resume.summary
    ? sentencesOf(resume.summary).filter(keep).join(' ').trim() || null
    : null;
  const experience = resume.experience.map((job) => ({
    ...job,
    highlights: job.highlights.filter(keep),
  }));
  return { resume: { ...resume, headline, summary, experience }, leftOut };
}
