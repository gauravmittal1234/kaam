import { recordNames, type PitchContext } from '../context';
import type { UnitTag } from '@/modules/study/grammar';
import { figuresIn } from '../resume';
import {
  bareName,
  isFirstPerson,
  isPlainAsk,
  isProposal,
  statesFactByRule,
  withoutPlannedCounts,
} from '../screen';
import { containsQuote } from '../text';
import { DOC_LABELS, type CheckedClaim, type EvidenceSource, type UnitRef } from '../types';
import type { Evidence, OwnDraft, OwnProblem } from './shape';

/**
 * The check of a draft by the candidate's own AI. No AI reads it here: code looks for each quote
 * in what Rolish holds and compares the sentence with the line it stands in.
 *
 * It is stricter than the usual check about the words, because nobody judges the meaning: a
 * figure, an employer or a strong word that the line does not have is refused. What it cannot
 * settle is said to be not checked, never waved through.
 */

export interface OwnCheck {
  /** Each with the line it rests on. */
  claims: CheckedClaim[];
  /** States a fact that nothing backs. Nothing is saved while one of these stands. */
  refused: { unit: UnitRef; problem: OwnProblem }[];
  /** Kept, and shown as not checked. */
  unchecked: UnitRef[];
  /** Sentences that rest on a page only their AI read, by the id of that page. */
  fromOwnPages: Map<string, string[]>;
}

const fold = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
const bare = (text: string) => fold(text.replace(/^[•\-*]\s+/, '')).replace(/[.!?]+$/, '');

const SMALL = new Set(
  'about after also been before could each every from have here into just more most much over same some such than that their them then there these they this those through very were what when where which while will with would your'.split(
    ' ',
  ),
);
/** The words that carry the meaning, cut short so that "merchant" and "merchants" are one. */
const contentWords = (text: string): Set<string> =>
  new Set(
    (fold(text).match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((word) => (word.length >= 4 && !SMALL.has(word)) || /\d/.test(word))
      .map((word) => word.slice(0, 5)),
  );
const overlap = (sentence: string, line: string): number => {
  const said = contentWords(sentence);
  const held = contentWords(line);
  if (said.size === 0) return 0;
  return [...said].filter((word) => held.has(word)).length / said.size;
};

/** Words that make more of something. The line must have one of the same group. */
const STRONG: RegExp[] = [
  /\b(led|lead|leads|headed|head of)\b/i,
  /\b(managed|manage|manages|oversaw)\b/i,
  /\b(founded|founder|co-founded|co-founder)\b/i,
  /\b(won|award(s|ed)?|prizes?|patent(s|ed)?)\b/i,
  /\b(promoted|promotion)\b/i,
  /\b(certified|certification|certificate)\b/i,
  /\b(hired|recruited)\b/i,
  /\b(raised|funding|funded)\b/i,
  /\b(best|largest|biggest|fastest|top|leading|number one)\b/i,
  /\b(solely|single-?handedly|entirely)\b/i,
];
const NOT = /\b(not|never|no longer|cannot|nobody)\b|n['’]t\b/i;

/** The whole line of the source a quote stands in: a profile line names its job. */
function lineAround(source: EvidenceSource, quote: string): string {
  if (source.kind !== 'profile' && source.kind !== 'company_facts') return quote;
  const line = source.text.split('\n').find((one) => containsQuote(one, quote));
  return line ?? quote;
}

/** Why the line does not back the sentence, or null when it does as far as a rule can tell. */
function mismatch(unit: UnitRef, line: string, names: string[], least: number): string | null {
  const said = unit.lead ? `${unit.text} ${unit.lead}` : unit.text;
  const counted =
    unit.tag === 'plan' || isProposal(unit.text) ? withoutPlannedCounts(unit.text) : unit.text;
  const held = new Set(figuresIn(line));
  const figure = figuresIn(counted).find((one) => !held.has(one));
  if (figure !== undefined) return `The figure “${figure}” is not in the line you quoted.`;
  const folded = fold(line);
  // A highlight stands under its job: the program holds it to that job itself.
  const name = unit.within
    ? undefined
    : names
        .map((one) => [one, bareName(one)] as const)
        .find(([, one]) => one.length >= 3 && fold(said).includes(one) && !folded.includes(one));
  if (name) return `The line you quoted is not about ${name[0]}.`;
  const strong = STRONG.find((pattern) => pattern.test(unit.text) && !pattern.test(line));
  if (strong)
    return `The word “${strong.exec(unit.text)?.[0]}” says more than the line you quoted.`;
  if (NOT.test(unit.text) !== NOT.test(line))
    return 'The sentence and the line you quoted do not say the same: one of them says “not”.';
  if (overlap(unit.text, line) < least) return 'The line you quoted is about something else.';
  return null;
}

/** Evidence a stranger to the draft would accept, and what we look for by ourselves. */
const LEAST_GIVEN = 0.25;
const LEAST_FOUND = 0.85;
const LEAST_NEAR = 0.2;
const MAX_LINE = 600;

interface Line {
  source: EvidenceSource;
  text: string;
}
const linesOf = (source: EvidenceSource): Line[] =>
  source.text
    .split(/\n|(?<=[.!?])\s+(?=[A-Z])/)
    .map((text) => ({ source, text: text.replace(/^\s*[-•]\s+/, '').trim() }))
    .filter(({ text }) => text.length >= 10 && text.length <= MAX_LINE);

/** A line of a reading or a plan that says, with no "could" about it, how things are there. */
const HEDGED =
  /\b(could|may|might|would|should|probably|perhaps|likely|seems?|suppose|think|guess|if|can|will|expect|want|need)\b|\?$/i;
const SAYS_SO = /\b(is|are|was|were|has|have|had|does|do|did|already|keeps?|lacks?)\b/i;
const isUnhedged = (text: string, tag: UnitTag | undefined): boolean =>
  !HEDGED.test(text) &&
  (tag === 'plan'
    ? /\b(you|your \w+|the (team|company|product))\s+(already\s+)?(is|are|was|were|has|have|had|does|do|did|lacks?)\b/i.test(
        text,
      )
    : SAYS_SO.test(text));

const MENTIONS_FILES = /\battached\b/i;
const LINK = /https?:|www\.|\S@\S+\.\w/i;

export function checkByRule(
  units: UnitRef[],
  /** Subject and title: a few words that only name the idea. */
  titles: Set<string>,
  given: Evidence[],
  ownPages: OwnDraft['companyFacts'],
  context: PitchContext,
): OwnCheck {
  const { sources } = context;
  const names = recordNames(context.profile);
  const result: OwnCheck = { claims: [], refused: [], unchecked: [], fromOwnPages: new Map() };
  const evidence = given.map((item) => ({
    ...item,
    key: bare(item.sentence),
    sourceId: item.sourceId.replace(/^source[\s_:]+/i, '').trim(),
  }));
  const pageIds = new Set(ownPages.map((page) => page.id));
  const lines = new Map(sources.map((source) => [source, linesOf(source)]));

  for (const unit of units) {
    const { text } = unit;
    const isAboutCandidate = unit.doc === 'resume' || isFirstPerson(text);
    const allowed = isAboutCandidate
      ? sources.filter((source) => source.kind === 'profile')
      : sources;
    /** The nearest lines we hold, best first. */
    const near = allowed
      .flatMap((source) => lines.get(source) ?? [])
      .filter((line) => unit.within === undefined || containsQuote(unit.within, line.text))
      .map((line) => ({ ...line, share: overlap(text, line.text) }))
      .sort((a, b) => b.share - a.share);
    const refuse = (reason: string) => {
      const [best] = near;
      result.refused.push({
        unit,
        problem: {
          where: DOC_LABELS[unit.doc],
          sentence: text.replace(/^•\s+/, ''),
          reason,
          nearest:
            best && best.share >= LEAST_NEAR ? { sourceId: best.source.id, line: best.text } : null,
        },
      });
    };
    const back = (source: EvidenceSource, quote: string) =>
      result.claims.push({
        doc: unit.doc,
        sentence: text,
        claim: text.replace(/^•\s+/, '').slice(0, 600),
        sourceKind: source.kind,
        sourceLabel: source.label,
        sourceUrl: source.url,
        sourceFetchedAt: source.fetchedAt,
        quote,
        status: 'supported',
        checkedBy: 'rule',
      });

    // The candidate's own confirmed words, as they stand.
    const own = text.replace(/^[•\-*]\s+/, '');
    const home = sources.find(
      (source) => source.kind === 'profile' && containsQuote(source.text, own),
    );
    if (home && (unit.within === undefined || containsQuote(unit.within, own))) {
      back(home, own);
      continue;
    }
    if (LINK.test(text)) {
      refuse('Leave out links and addresses. Rolish adds the one link there is.');
      continue;
    }
    if (unit.doc !== 'resume' && isPlainAsk(text, names)) continue;

    const key = bare(text);
    const mine = evidence.filter(
      (item) =>
        item.key === key ||
        (item.key.length >= 20 && key.includes(item.key)) ||
        (key.length >= 20 && item.key.includes(key)),
    );

    // A page only their AI has read is no evidence here. It can never vouch for the candidate.
    const ownPage = mine.find((item) => pageIds.has(item.sourceId));
    if (ownPage && !isAboutCandidate) {
      result.unchecked.push(unit);
      result.fromOwnPages.set(ownPage.sourceId, [
        ...(result.fromOwnPages.get(ownPage.sourceId) ?? []),
        text,
      ]);
      continue;
    }

    let why: string | null = null;
    let isBacked = false;
    for (const { sourceId, quote } of mine) {
      const named = allowed.find((source) => source.id === sourceId);
      const source =
        named && containsQuote(named.text, quote)
          ? named
          : allowed.find((one) => containsQuote(one.text, quote));
      if (!source) {
        why ??= isAboutCandidate
          ? 'The quote is not in the profile, word for word. What is said about the candidate can only rest on the profile.'
          : 'The quote is not in any source, word for word.';
        continue;
      }
      if (unit.within !== undefined && !containsQuote(unit.within, quote)) {
        why ??= 'The quote is about another job than the one this line stands under.';
        continue;
      }
      const wrong = mismatch(unit, lineAround(source, quote), names, LEAST_GIVEN);
      if (wrong) why ??= wrong;
      else {
        back(source, quote);
        isBacked = true;
      }
    }
    if (isBacked) continue;

    // No evidence came with it, or it does not hold: a line that plainly says the same will do.
    const canLookUp = !unit.tag && !isProposal(text) && contentWords(text).size >= 3;
    const found = near.find(
      (line) =>
        canLookUp &&
        line.share >= LEAST_FOUND &&
        containsQuote(line.source.text, line.text) &&
        mismatch(unit, line.text, names, LEAST_FOUND) === null,
    );
    if (found) {
      back(found.source, found.text);
      continue;
    }

    const isFactLine = unit.doc === 'resume' || (unit.doc === 'case_study' && !unit.tag);
    const isUnproven = isAboutCandidate && why !== null;
    if (isFactLine || isUnproven || statesFactByRule(text, names, unit.tag === 'plan')) {
      refuse(why ?? 'It states a fact, and no quote came with it.');
    } else if (
      why !== null ||
      (unit.tag
        ? isUnhedged(text, unit.tag)
        : !titles.has(text) && !isProposal(text) && !MENTIONS_FILES.test(text))
    ) {
      result.unchecked.push(unit);
    }
  }
  return result;
}
