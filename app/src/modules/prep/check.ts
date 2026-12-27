import type { z } from 'zod';
import { containsQuote } from '@/modules/pitch';
import {
  briefSchema,
  type Anchor,
  type CompanyBrief,
  type Point,
  type PrepPack,
  type PrepSource,
  type askSchema,
  type practiceSchema,
  type questionsSchema,
  type startSchema,
} from './types';
import { KnownFigures, isPercent } from './figures';
import { workOut } from './sums';

/**
 * What keeps a pack from being generic or made up. No AI is involved here.
 *
 * - A fact about the company stays only with a source that exists, and only if every figure
 *   in it is a figure the research found.
 * - A question, a point or a case stays only if it rests on something: a line that is really
 *   in the CV or the job description, or a source.
 * - Sums are done here (`sums.ts`).
 */

// --- the company -----------------------------------------------------------------

/**
 * The brief with everything unsupported taken out, and its sources numbered afresh in the
 * order they are used. `notes` is the research it was put together from.
 */
export function cleanBrief(
  brief: CompanyBrief,
  notes: string,
  sources: PrepSource[],
): { brief: CompanyBrief; sources: PrepSource[] } {
  // Only lines that carry a source count: what the AI says around them is not evidence.
  const lines = notes.split('\n').flatMap((line) => {
    const marks = [...line.matchAll(/\[(\d+)\]/g)].map((mark) => Number(mark[1]));
    const cited = marks.filter((number) => sources[number - 1]);
    return cited.length > 0 ? [{ line, cited }] : [];
  });
  const known = new KnownFigures(...lines.map(({ line }) => line));
  const kept: PrepSource[] = [];
  const renumbered = new Map<number, number>();
  const cite = (numbers: number[]): number[] =>
    [...new Set(numbers)].flatMap((number) => {
      const source = sources[number - 1];
      if (!source) return [];
      let next = renumbered.get(number);
      if (next === undefined) {
        next = kept.push(source);
        renumbered.set(number, next);
      }
      return [next];
    });
  const isSourced = (numbers: number[]) => numbers.some((number) => sources[number - 1]);
  const isBacked = (words: string[], numbers: number[]) =>
    isSourced(numbers) && known.hasAll(...words);
  /** The sources given, and the one behind the figures if they came from elsewhere. */
  const citeFor = (words: string[], numbers: number[]): number[] => {
    const own = new KnownFigures(
      ...lines
        .filter(({ cited }) => cited.some((number) => numbers.includes(number)))
        .map(({ line }) => line),
    );
    if (own.hasAll(...words)) return cite(numbers);
    const better = lines.find(({ line }) => new KnownFigures(line).hasAll(...words));
    return cite([...numbers, ...(better?.cited.slice(0, 2) ?? [])]);
  };
  const facts = <T extends { text: string; when?: string; sources: number[] }>(items: T[]): T[] =>
    items
      .filter((item) => isBacked([item.text, item.when ?? ''], item.sources))
      .map((item) => ({ ...item, sources: citeFor([item.text], item.sources) }));

  const { moneyTable: table } = brief;
  const rows = table.rows.filter(
    (row) =>
      row.values.length === table.periods.length &&
      row.values.some((value) => /\d/.test(value)) &&
      known.hasAll(row.label, ...row.values.map((value) => withUnit(value, table.unit))),
  );
  const hasTable =
    rows.length > 0 && table.periods.length > 0 && isBacked(table.periods, table.sources);

  const cleaned: CompanyBrief = {
    isRightCompany: brief.isRightCompany,
    summary: isBacked([brief.summary.text], brief.summary.sources)
      ? { text: brief.summary.text, sources: cite(brief.summary.sources) }
      : { text: 'We found too little in public to describe this company.', sources: [] },
    listing: brief.listing,
    thesis: isBacked([brief.thesis.text], brief.thesis.sources)
      ? { text: brief.thesis.text, sources: cite(brief.thesis.sources) }
      : { text: 'We found too little in public to say what matters most here now.', sources: [] },
    business: facts(brief.business),
    competitors: brief.competitors
      .filter((item) => isBacked([item.name, item.difference], item.sources))
      .map((item) => ({ ...item, sources: citeFor([item.difference], item.sources) })),
    money: facts(brief.money),
    moneyTable: hasTable
      ? { ...table, rows, sources: cite(table.sources) }
      : { unit: '', periods: [], rows: [], sources: [] },
    news: brief.news
      .filter((item) => isBacked([item.text, item.date, item.whyItMatters], item.sources))
      .map((item) => ({ ...item, sources: citeFor([item.text], item.sources) })),
    projects: brief.projects
      .filter((item) => isBacked([item.name, item.detail], item.sources))
      .map((item) => ({ ...item, sources: citeFor([item.detail], item.sources) })),
    people: brief.people
      .filter((item) => isBacked([item.role, item.background, item.caresAbout], item.sources))
      .map((item) => ({ ...item, sources: cite(item.sources) })),
    risks: facts(brief.risks),
    interviewReports: facts(brief.interviewReports),
    gaps: brief.gaps.filter((gap) => known.hasAll(gap)),
  };
  return { brief: briefSchema.parse(cleaned), sources: kept };
}

/** A cell of the table with the size its heading gives, so that it can be compared. */
function withUnit(value: string, unit: string): string {
  const size = /\b(?:crore|lakh|million|billion|thousand)\b/i.exec(unit)?.[0];
  return size && /^[₹$\s\d,.()-]+$/.test(value) && /\d/.test(value) ? `${value} ${size}` : value;
}

/** The brief as numbered lines the AI can point at. */
export function briefText(brief: CompanyBrief): string {
  const marks = (numbers: number[]) => numbers.map((number) => `[${number}]`).join('');
  const fact = (item: { text: string; when: string; kind: string; sources: number[] }) =>
    `- ${item.text} (${[item.kind, item.when].filter(Boolean).join(', ')}) ${marks(item.sources)}`;
  const table = brief.moneyTable;
  const part = (title: string, lines: string[]) =>
    lines.length > 0 ? [`${title}:`, ...lines, ''] : [];
  return [
    `Summary: ${brief.summary.text} ${marks(brief.summary.sources)}`,
    `What matters now: ${brief.thesis.text} ${marks(brief.thesis.sources)}`,
    `Listing: ${brief.listing}`,
    '',
    ...part('Business', brief.business.map(fact)),
    ...part(
      'Competitors',
      brief.competitors.map((item) => `- ${item.name}: ${item.difference} ${marks(item.sources)}`),
    ),
    ...part('Money', brief.money.map(fact)),
    ...part(
      `Figures (${table.unit}) ${marks(table.sources)}`,
      table.rows.map(
        (row) =>
          `- ${row.label}: ${row.values.map((value, at) => `${table.periods[at]} ${withUnit(value, table.unit)}`).join('; ')}`,
      ),
    ),
    ...part(
      'News',
      brief.news.map((item) => `- ${item.date}: ${item.text} ${marks(item.sources)}`),
    ),
    ...part(
      'Projects',
      brief.projects.map(
        (item) => `- ${item.name} (${item.state}): ${item.detail} ${marks(item.sources)}`,
      ),
    ),
    ...part(
      'People',
      brief.people.map(
        (item) =>
          `- ${item.name}, ${item.role}. ${item.background} ${item.caresAbout} ${marks(item.sources)}`,
      ),
    ),
    ...part('Risks', brief.risks.map(fact)),
    ...part('What candidates report about its interviews', brief.interviewReports.map(fact)),
    ...part(
      'Not found',
      brief.gaps.map((gap) => `- ${gap}`),
    ),
  ].join('\n');
}

// --- the pack --------------------------------------------------------------------

export interface Evidence {
  /** The confirmed profile, without the candidate's name. */
  cv: string;
  job: string;
  brief: CompanyBrief;
  sources: PrepSource[];
}

type Drafts = {
  start: z.infer<typeof startSchema>;
  questions: z.infer<typeof questionsSchema>['questions'];
  ask: z.infer<typeof askSchema>['ask'];
  practice: z.infer<typeof practiceSchema>;
};

export function cleanPack(draft: Drafts, evidence: Evidence): PrepPack {
  const facts = [evidence.cv, evidence.job, briefText(evidence.brief)];
  const known = new KnownFigures(...facts);
  const cvFigures = new KnownFigures(evidence.cv);
  const real = (numbers: number[]) =>
    [...new Set(numbers)].filter((number) => evidence.sources[number - 1] !== undefined);
  const says = (...words: string[]) => known.hasAll(...words);

  /** The anchor with only what is real in it, or null when nothing holds it. */
  const anchor = <T extends Anchor | Point>(item: T): T | null => {
    if (item.from === 'company') {
      const sources = real(item.sources);
      return sources.length > 0 ? { ...item, quote: '', sources } : null;
    }
    if (item.from === 'advice') return { ...item, quote: '', sources: [] };
    const source = item.from === 'cv' ? evidence.cv : evidence.job;
    return containsQuote(source, item.quote) ? { ...item, sources: [] } : null;
  };
  const points = (items: Point[]): Point[] =>
    items.flatMap((item) => {
      const held = anchor(item);
      if (!held || !says(item.text)) return [];
      // What is said about the candidate may only use the candidate's own figures.
      if (item.from === 'cv' && !cvFigures.hasAll(item.text)) return [];
      return [held];
    });
  /** Points stated as fact, about the company or the candidate: advice has no place here. */
  const stated = (items: Point[]) => points(items.filter((item) => item.from !== 'advice'));
  /** Items resting on something real, with every figure in `words` accounted for. */
  const held = <T extends { anchor: Anchor }>(items: T[], words: (item: T) => string[]): T[] =>
    items.flatMap((item) => {
      const real = anchor(item.anchor);
      return real && says(...words(item)) ? [{ ...item, anchor: real }] : [];
    });

  /** The sentences whose figures are all accounted for. */
  const sound = (words: string, extra: string[] = []) => {
    const all = new KnownFigures(...facts, ...extra);
    return words
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => all.hasAll(sentence))
      .join(' ');
  };

  const { start, practice } = draft;
  return {
    start: {
      oneThing: sound(start.oneThing),
      essentials: stated(start.essentials),
      whyCompany: stated(start.whyCompany),
      whyYou: stated(start.whyYou),
      intro: stated(start.intro),
      gaps: held(start.gaps, (item) => [item.gap, item.howToHandle]),
      rounds: start.rounds
        .filter((item) => says(item.looksFor))
        .map((item) => ({ ...item, howToShowIt: points(item.howToShowIt) })),
    },
    questions: held(withoutRepeats(draft.questions), (item) => [
      item.question,
      item.whyAsked,
      item.followUp,
      item.trap,
    ])
      .map((item) => ({ ...item, answer: points(item.answer) }))
      // An answer with nothing of the candidate's or the company's in it would be generic.
      .filter((item) => item.answer.some((point) => point.from !== 'advice')),
    ask: held(draft.ask, (item) => [
      item.question,
      item.whyItIsSharp,
      item.goodAnswer,
      item.warningSign,
    ]),
    practice: {
      likelihood: sound(practice.likelihood),
      guesstimates: held(practice.guesstimates, (item) => [item.question, item.whyThisOne]).flatMap(
        (item) => {
          const inputs = item.inputs.map((input) => {
            const sources = real(input.sources);
            const isFound = sources.length > 0 && known.hasValue(input.value, input.unit);
            return isFound && input.basis === 'source'
              ? { ...input, sources }
              : { ...input, basis: 'assumption' as const, sources: [] };
          });
          const results = workOut(inputs, item.steps);
          if (!results) return [];
          const inUse = inputs.map(
            (input) => `${input.value}${isPercent(input.unit) ? '%' : ` ${input.unit}`}`,
          );
          const all = new KnownFigures(...facts, ...inUse);
          const labels = [...inputs, ...item.steps].map((line) => line.label);
          if (!all.hasAll(...labels)) return [];
          return [
            {
              ...item,
              inputs: inputs.map((input) => ({
                ...input,
                reason: sound(input.reason, inUse) || 'An assumption: say it aloud and defend it.',
              })),
              results,
              // Totals are ours to state, so a sentence with another figure in it goes.
              soundness: sound(item.soundness, inUse),
              goDeeper: sound(item.goDeeper, inUse),
            },
          ];
        },
      ),
      cases: held(practice.cases, (item) => [item.title, item.prompt, item.strongAnswer]).map(
        (item) => ({
          ...item,
          known: points(item.known),
          approach: item.approach.filter((step) => says(step.step, step.detail)),
          pushback: item.pushback.filter((line) => says(line)),
        }),
      ),
    },
  };
}

/** The words that carry a question's meaning. */
const wordsOf = (question: string) =>
  new Set((question.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((word) => word.length > 3));

/** Two lists are written side by side, so the same question can come twice. The first stays. */
export function withoutRepeats<T extends { question: string }>(items: T[]): T[] {
  const kept: { item: T; words: Set<string> }[] = [];
  for (const item of items) {
    const words = wordsOf(item.question);
    const isRepeat = kept.some((earlier) => {
      const shared = [...words].filter((word) => earlier.words.has(word)).length;
      return shared >= 3 && shared / Math.min(words.size, earlier.words.size) >= 0.7;
    });
    if (!isRepeat) kept.push({ item, words });
  }
  return kept.map(({ item }) => item);
}
