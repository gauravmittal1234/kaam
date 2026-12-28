import { descriptionBlocks } from '@/lib/description-blocks';
import { mentions, namesOf } from './score';

/**
 * Why somebody fits, as their words beside the company's: a line of the posting that names a
 * skill, and the line of the candidate's own resume that shows it. Both are quoted as they
 * stand; nothing is written here. The posting is text from outside: show it as text.
 */
export interface EvidencePair {
  skill: string;
  need: string;
  /** Null when the skill is only in their list of skills. */
  yours: { text: string; where: string } | null;
}

interface Person {
  /** `isIn` decides instead of the skill's name whether a line speaks of it. */
  skills: { name: string; isIn?: (line: string) => boolean }[];
  experience: { title: string; company: string; highlights: { text: string }[] }[];
}

const LONGEST = 180;
const names = (text: string, { name: skill, isIn }: Person['skills'][number]) => {
  if (isIn) return isIn(text);
  const lower = text.toLowerCase();
  return [skill, ...namesOf(skill).filter((name) => name.length > 2)].some((name) =>
    mentions(text, lower, name),
  );
};
/** The sentence of a paragraph that names the skill; a paragraph whole is too much to quote. */
export const sentences = (text: string) =>
  text.length <= LONGEST ? [text] : text.split(/(?<=[.!?])\s+(?=[A-Z])/);

export function evidencePairs(description: string, person: Person, most = 3): EvidencePair[] {
  const lines = descriptionBlocks(description)
    .flatMap((block) => (block.kind === 'list' ? block.items : sentences(block.text)))
    .filter((line) => line.length <= LONGEST);
  const own = person.experience.flatMap((job) =>
    job.highlights.map(({ text }) => ({ text, where: `${job.title}, ${job.company}` })),
  );
  const found = person.skills.flatMap((skill) => {
    const { name } = skill;
    const need = lines.find((line) => names(line, skill));
    if (!need) return [];
    return [{ skill: name, need, yours: own.find(({ text }) => names(text, skill)) ?? null }];
  });
  // One line of either side is quoted once: the second time it proves nothing more.
  const seen = new Set<string>();
  return found
    .sort((a, b) => Number(b.yours !== null) - Number(a.yours !== null))
    .filter(({ need, yours }) => {
      const quoted = [need, ...(yours ? [yours.text] : [])];
      if (quoted.some((text) => seen.has(text))) return false;
      quoted.forEach((text) => seen.add(text));
      return true;
    })
    .slice(0, most);
}

export interface PostingSection {
  title: string | null;
  text: string;
}

const isHeading = (line: string) =>
  line.length <= 70 && (/:$/.test(line) || (/^[A-Z]/.test(line) && !/[.!?,;]$/.test(line)));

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
    if (!line.startsWith('•') && isHeading(line) && next && !isHeading(next)) {
      sections.push({ title: line.replace(/:$/, ''), lines: [] });
    } else sections.at(-1)?.lines.push(line);
  });
  return sections
    .filter(({ title, lines: under }) => title !== null || under.length > 0)
    .map(({ title, lines: under }) => ({ title, text: under.join('\n') }));
}
