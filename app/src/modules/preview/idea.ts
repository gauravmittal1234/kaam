import { descriptionBlocks } from '@/lib/description-blocks';
import { evidencePairs, postingSections, sentences, skillsOnOneLine } from '@/modules/matching';
import { inFirstPerson, isDeed } from './deeds';
import { headingOf, type ResumeLine } from './resume/lines';
import { KNOWN_TERMS, listedSkills, termsFrom } from './terms';

/**
 * What a job needs beside what a person did, and the first line of a page made from those two.
 * Fixed rules, no AI: both sides are quoted, and what they share is named so that anyone can judge
 * it. Where nothing fits, the answer is that nothing does.
 */

export interface IdeaPair {
  skill: string;
  /** What joins the two: the words for it in their line, and in the person's own. */
  shared: { need: string; yours: string };
  need: string;
  /** The line as it stands in the resume. Null when the skill is only in their list of skills. */
  yours: string | null;
}
export interface Idea {
  /** One to three, the strongest first. Empty: nothing in the resume fits this job. */
  pairs: IdeaPair[];
  opening: string | null;
}

const MOST = 3;
const LONGEST_NEED = 180;

/** Parts of a posting about something other than the work. */
const NOT_THE_WORK =
  /\b(about (?!you\b|the (?:role|job|position|work)\b)|who we are|our (?:story|mission|values|culture)|why (?:join|work|us|you)|benefits?|perks?|what we offer|what you(?:'|’)?ll get|we offer|compensation|salary|equal|diversity|privacy|how to apply|(?:hiring|interview) process|nice to have|good to have|bonus|preferred|plus(?:es)?|not|won(?:'|’)?t|isn(?:'|’)?t)\b/i;
const THE_WORK =
  /\b(about (?:you|the (?:role|job|position|work))|requirements?|responsibilit(?:y|ies)|qualifications?|what you(?:'|’)?(?:ll| will)? (?:do|be doing|bring|need)|what you will|you(?:'|’)?ll|you will|you have|you are|looking for|look for|must have|need|skills|who you are|the role|the job|your role|duties|experience)\b/i;
/** A wish or a refusal is not a need, and a line with an address is not for quoting. */
const NOT_A_NEED =
  /\b(?:nice to have|good to have|bonus|preferred|preferably|(?:a|big|huge|strong) plus|optional|no|not|never|we(?:'|’)?re (?!looking|hiring|seeking)|we are (?!looking|hiring|seeking)|founded|communication skills|our (?:customers|investors|clients)|equal opportunity|regardless)\b|n(?:'|’)t\b|^need\b|@|https?:|www\./i;
const ASKS =
  /\b(you|your|you(?:'|’)ll|experience|ability|able to|responsible|must|proficien\w+|expertise|knowledge|comfort\w*|fluen\w+|hands-on|degree|strong|solid)\b/i;
/** How a posting starts a line about the work: with the thing to do. */
const DOES =
  /^(?:own|build|drive|lead|run|manage|work|define|design|develop|create|write|set|decide|coach|improve|deliver|ship|plan|partner|collaborate|coordinate|conduct|analy[sz]e|identify|monitor|maintain|support|prepare|handle|ensure|execute|implement|grow|sell|close|hire|review|oversee|track|report|translate|launch|optimi[sz]e|research|test|automate|architect|negotiate|reconcile|process|train|mentor|help|use|take|make|find|keep|turn|develop)\b/i;
const CONTACT = /@|https?:|www\.|linkedin\.com|\+?\d[\d\s()-]{8,}\d/i;

/** The lines of a posting that say what the person has to do or know. */
export function needsOf(description: string): string[] {
  const sections = postingSections(description);
  // In a short post with no heading about the work, a list under no heading is about the work.
  const isBare = !sections.some(({ title }) => title !== null && THE_WORK.test(title));
  return sections.flatMap(({ title, text }) => {
    if (title && NOT_THE_WORK.test(title)) return [];
    const isTheWork = title === null ? isBare : THE_WORK.test(title);
    return descriptionBlocks(text)
      .flatMap((block) =>
        block.kind === 'list'
          ? block.items.map((line) => ({ line, isItem: true }))
          : (skillsOnOneLine(block.text)?.map((line) => ({ line, isItem: true })) ??
            sentences(block.text).map((line) => ({ line, isItem: false }))),
      )
      .map(({ line, isItem }) => ({ line: line.replace(/^[^\p{L}\p{N}(“"‘']+/u, ''), isItem }))
      .filter(
        ({ line, isItem }) =>
          line.length <= LONGEST_NEED &&
          // Two words say something only in a list of what is needed.
          ((isTheWork && isItem) || line.split(' ').length >= 3) &&
          !NOT_A_NEED.test(line) &&
          // Cut short by the posting itself.
          !/(?:[,:–—-]|\b(?:and|or|with|of|the|to))$/i.test(line) &&
          ((isTheWork && isItem) || ASKS.test(line) || DOES.test(line)),
      )
      .map(({ line }) => line);
  });
}

/** What the resume says they did. Lines with a figure first: they say the most. */
export function deedsOf(lines: ResumeLine[]): string[] {
  const deeds = lines
    .filter(({ section }) => section === 'done' || section === null)
    .flatMap(({ text }) => (text.length > 220 ? text.split(/(?<=[.!?])\s+(?=[A-Z])/) : [text]))
    .filter((text) => isDeed(text) && !CONTACT.test(text));
  const hasFigure = (text: string) => /\d/.test(text);
  return [...deeds.filter(hasFigure), ...deeds.filter((text) => !hasFigure(text))];
}

export interface Reading {
  deeds: string[];
  terms: typeof KNOWN_TERMS;
  /** What they list as their skills, whether or not a line shows it. */
  listed: ReturnType<typeof listedSkills>;
}

/** The lines of their skills, also where the heading and the list share one line. */
const skillLines = (lines: ResumeLine[]) =>
  lines
    .filter(
      ({ text, section }) =>
        section === 'skills' || headingOf(/^([^:]{3,45}):\s*\S/.exec(text)?.[1] ?? '') === 'skills',
    )
    .map(({ text }) => text);

export function readingOf(lines: ResumeLine[]): Reading {
  const deeds = deedsOf(lines);
  const skills = skillLines(lines);
  const terms = [...KNOWN_TERMS, ...termsFrom(skills)];
  // Only what the person did something with, in the order of their strongest lines.
  const first = (isIn: (line: string) => boolean) => deeds.findIndex(isIn);
  return {
    deeds,
    terms: terms
      .map((term) => ({ term, at: first(term.isIn) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at)
      .map(({ term }) => term),
    listed: listedSkills(skills),
  };
}

/** The words for a skill as this line has them. */
const written = (name: string, line: string) => {
  const at = line.toLowerCase().indexOf(name.toLowerCase());
  return at < 0 ? name : line.slice(at, at + name.length);
};

/**
 * The same pairs that somebody signed in sees on a job: a line of theirs where one shows the
 * skill, and otherwise the skill they list.
 */
export function ideaFor(description: string, { deeds, terms, listed }: Reading): Idea {
  const needs = needsOf(description);
  const wordsFor = (name: string, line: string) =>
    terms.find((term) => term.name === name)?.wordsIn(line) ?? written(name, line);
  // A skill that a line already answers for is not counted again from the list.
  const isAnswered = (name: string) =>
    terms.some((term) => term.wordsIn(name) === name && needs.some(term.isIn));
  const pairs = evidencePairs(
    needs.map((line) => `• ${line}`).join('\n'),
    {
      skills: [...terms, ...listed.filter(({ name }) => !isAnswered(name))],
      experience: [{ title: '', company: '', highlights: deeds.map((text) => ({ text })) }],
    },
    MOST,
  ).map(({ skill, need, yours }) => ({
    skill,
    shared: { need: wordsFor(skill, need), yours: yours ? wordsFor(skill, yours.text) : skill },
    need,
    yours: yours?.text ?? null,
  }));
  const [first] = pairs;
  return { pairs, opening: first?.yours ? openingOf({ ...first, yours: first.yours }) : null };
}

/** Their line quoted and the person's own said by them: nothing is added to either. */
export function openingOf({ need, yours }: { need: string; yours: string }): string | null {
  const said = inFirstPerson(yours);
  if (!said) return null;
  return `Your post says “${need.replace(/[\s.;:,]+$/, '').replace(/[“”"]/g, "'")}”. ${said}`;
}
