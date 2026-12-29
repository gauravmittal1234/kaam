import { descriptionBlocks, listItem } from '@/lib/description-blocks';
import { namesSkill, skillsLacking } from './score';

/**
 * Why somebody fits, as their words beside the company's: a line of the posting that names a
 * skill, and the line of the candidate's own resume that shows it. Both are quoted as they
 * stand; nothing is written here. The posting is text from outside: show it as text.
 */
export interface EvidencePair {
  skill: string;
  need: string;
  /** What else the same line asks for that is not in their profile: it is met in part only. */
  missing: string[];
  /** Null when the skill is only in their list of skills. */
  yours: { text: string; where: string; title: string; company: string } | null;
}

interface Person {
  /** `isIn` decides instead of the skill's name whether a line speaks of it. */
  skills: { name: string; isIn?: (line: string) => boolean }[];
  experience: { title: string; company: string; highlights: { text: string }[] }[];
}

const LONGEST = 180;
const names = (text: string, { name: skill, isIn }: Person['skills'][number]) => {
  if (isIn) return isIn(text);
  return namesSkill(text, text.toLowerCase(), skill);
};
/** The sentence of a paragraph that names the skill; a paragraph whole is too much to quote. */
export const sentences = (text: string) =>
  text.length <= LONGEST ? [text] : text.split(/(?<=[.!?])\s+(?=[A-Z])/);

/** "Skills: SQL, Pricing" is a list on one line: each name is quoted by itself. */
export const skillsOnOneLine = (text: string) => /^Skills: (.+)$/.exec(text)?.[1]?.split(', ');

export function evidencePairs(description: string, person: Person, most = 3): EvidencePair[] {
  const lines = descriptionBlocks(description)
    .flatMap((block) =>
      block.kind === 'list' ? block.items : (skillsOnOneLine(block.text) ?? sentences(block.text)),
    )
    .filter((line) => line.length <= LONGEST);
  const own = person.experience.flatMap((job) =>
    job.highlights.map(({ text }) => ({
      text,
      where: `${job.title}, ${job.company}`,
      title: job.title,
      company: job.company,
    })),
  );
  const listed = person.skills.map(({ name }) => name);
  const found = person.skills.flatMap((skill) => {
    const { name } = skill;
    const need = lines.find((line) => names(line, skill));
    if (!need) return [];
    const missing = skillsLacking(need, listed);
    return [
      { skill: name, need, missing, yours: own.find(({ text }) => names(text, skill)) ?? null },
    ];
  });
  // One line of either side is quoted once: the second time it proves nothing more.
  const seen = new Set<string>();
  return (
    found
      // What is met whole comes first, then what they can show and not only list.
      .sort(
        (a, b) =>
          Number(a.missing.length > 0) - Number(b.missing.length > 0) ||
          Number(b.yours !== null) - Number(a.yours !== null),
      )
      .filter(({ need, yours }) => {
        const quoted = [need, ...(yours ? [yours.text] : [])];
        if (quoted.some((text) => seen.has(text))) return false;
        quoted.forEach((text) => seen.add(text));
        return true;
      })
      .slice(0, most)
  );
}

const ABOUT_WORK =
  /what you.{0,12}(do|own|work on)|responsib|the (role|job|work)\b|about (this|the) (role|job)|your (role|work)|day to day/i;

/**
 * One line of the posting about the work itself, quoted as it stands: from the part whose
 * heading says so, or else how the posting opens. Null: it has no words.
 */
export function workLine(description: string): string | null {
  const sections = postingSections(description).filter(({ text }) => text);
  const about = sections.find(({ title }) => title && ABOUT_WORK.test(title)) ?? sections[0];
  const [first] = about ? descriptionBlocks(about.text) : [];
  if (!first) return null;
  return (first.kind === 'list' ? first.items[0] : sentences(first.text)[0]) ?? null;
}

export interface PostingSection {
  title: string | null;
  text: string;
}

const isHeading = (line: string) =>
  listItem(line) === null &&
  line.length <= 70 &&
  (/:$/.test(line) || (/^[A-Z]/.test(line) && !/[.!?,;]$/.test(line)));

/** The posting cut at its own headings, so that it can be folded. Every line is kept. */
export function postingSections(description: string): PostingSection[] {
  const lines = description
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const sections: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }];
  lines.forEach((line, index) => {
    const next = lines[index + 1];
    // A heading has something under it that is not a heading too.
    if (isHeading(line) && next && !isHeading(next)) {
      sections.push({ title: line.replace(/:$/, ''), lines: [] });
    } else sections.at(-1)?.lines.push(line);
  });
  return sections
    .filter(({ title, lines: under }) => title !== null || under.length > 0)
    .map(({ title, lines: under }) => ({ title, text: under.join('\n') }));
}
