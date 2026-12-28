import { descriptionBlocks } from '@/lib/description-blocks';
import { evidencePairs, postingSections, sentences } from '@/modules/matching';
import { inFirstPerson, isDeed } from './deeds';
import type { ResumeLine } from './resume/lines';
import { KNOWN_TERMS, termsFrom } from './terms';

/**
 * What a job needs beside what a person did, and the first line of a page made from those two.
 * Fixed rules, no AI: both sides are quoted, and what they share is named so that anyone can judge
 * it. Where nothing fits, the answer is that nothing does.
 */

export interface IdeaPair {
  /** What joins the two: the words for it in their line, and in the person's own. */
  shared: { need: string; yours: string };
  need: string;
  /** The line as it stands in the resume. */
  yours: string;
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
  return postingSections(description).flatMap(({ title, text }) => {
    if (title && NOT_THE_WORK.test(title)) return [];
    const isTheWork = title !== null && THE_WORK.test(title);
    return descriptionBlocks(text)
      .flatMap((block) =>
        block.kind === 'list'
          ? block.items.map((line) => ({ line, isItem: true }))
          : sentences(block.text).map((line) => ({ line, isItem: false })),
      )
      .map(({ line, isItem }) => ({ line: line.replace(/^[^\p{L}\p{N}(“"‘']+/u, ''), isItem }))
      .filter(
        ({ line, isItem }) =>
          line.length <= LONGEST_NEED &&
          line.split(' ').length >= 3 &&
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
}

export function readingOf(lines: ResumeLine[]): Reading {
  const deeds = deedsOf(lines);
  const terms = [
    ...KNOWN_TERMS,
    ...termsFrom(lines.filter(({ section }) => section === 'skills').map(({ text }) => text)),
  ];
  // Only what the person did something with, in the order of their strongest lines.
  const first = (isIn: (line: string) => boolean) => deeds.findIndex(isIn);
  return {
    deeds,
    terms: terms
      .map((term) => ({ term, at: first(term.isIn) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at)
      .map(({ term }) => term),
  };
}

export function ideaFor(description: string, { deeds, terms }: Reading): Idea {
  const needs = needsOf(description);
  const wordsFor = (name: string, line: string) =>
    terms.find((term) => term.name === name)?.wordsIn(line) ?? name;
  const pairs = evidencePairs(
    needs.map((line) => `• ${line}`).join('\n'),
    {
      skills: terms,
      experience: [{ title: '', company: '', highlights: deeds.map((text) => ({ text })) }],
    },
    MOST,
  ).flatMap(({ skill, need, yours }) =>
    yours
      ? [
          {
            shared: { need: wordsFor(skill, need), yours: wordsFor(skill, yours.text) },
            need,
            yours: yours.text,
          },
        ]
      : [],
  );
  return { pairs, opening: pairs[0] ? openingOf(pairs[0]) : null };
}

/** Their line quoted and the person's own said by them: nothing is added to either. */
export function openingOf({ need, yours }: Pick<IdeaPair, 'need' | 'yours'>): string | null {
  const said = inFirstPerson(yours);
  if (!said) return null;
  return `Your post says “${need.replace(/[\s.;:,]+$/, '').replace(/[“”"]/g, "'")}”. ${said}`;
}
