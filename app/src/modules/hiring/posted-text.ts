/**
 * The text of a role posted on Rolish: what was typed, then the skills and the experience as two
 * lines, so that matching and everything else that reads a posting finds them. A screen takes
 * them out again and shows them as facts, once.
 */

export interface PostedText {
  description: string;
  skills: string[];
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
}

const years = (count: number) => (count === 1 ? '1 year' : `${count} years`);

function experienceText(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return min === max ? years(min) : `${min} to ${max} years`;
  if (min !== null) return `${years(min)} or more`;
  return max !== null ? `up to ${years(max)}` : null;
}

export function composeDescription(role: PostedText): string {
  const experience = experienceText(role.experienceMinYears, role.experienceMaxYears);
  const extras = [
    ...(role.skills.length > 0 ? [`Skills: ${role.skills.join(', ')}`] : []),
    ...(experience ? [`Experience: ${experience}`] : []),
  ];
  return extras.length > 0 ? `${role.description}\n\n${extras.join('\n')}` : role.description;
}

/** Only at the very end, after an empty line, and only as `composeDescription` writes them. */
const YEARS = String.raw`Experience: ((?:up to )?\d{1,2}(?: to \d{1,2})? years?(?: or more)?)`;
const FACTS = new RegExp(String.raw`\n\n(?:Skills: ([^\n]+)(?:\n${YEARS})?|${YEARS})$`);

export function splitPosted(text: string): {
  description: string;
  skills: string[];
  experience: string | null;
} {
  const found = FACTS.exec(text);
  if (!found) return { description: text, skills: [], experience: null };
  const experience = (found[2] ?? found[3])?.replace(/^((?:up to )?1) years/, '$1 year') ?? null;
  return {
    description: text.slice(0, found.index),
    skills: found[1]?.split(', ') ?? [],
    experience: experience && experience.replace(/^up/, 'Up'),
  };
}
