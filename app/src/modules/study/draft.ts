import { z } from 'zod';
import {
  STARTING_POINT,
  STUDY_KINDS,
  weekSpan,
  type LineKey,
  type Study,
  type StudyKind,
  type StudyLine,
} from './grammar';
import { lensGuide, partName, type LensKey } from './lens';

/** What the AI answers with, the brief it gets, and the study made from its answer. */

const line = (max: number) => z.string().trim().min(1).max(max);
const list = <T extends z.ZodType>(item: T, max: number) => z.array(item).min(1).max(max);

const FITS = ['strong', 'fair', 'weak'] as const;
export type Fit = (typeof FITS)[number];
const topicSchema = z.object({
  title: line(160),
  because: line(400),
  company: z.enum(FITS),
  role: z.enum(FITS),
  candidate: z.enum(FITS),
});
export type StudyTopic = z.infer<typeof topicSchema>;
export const topicsDraftSchema = z.object({
  weighed: list(topicSchema, 5),
  /** Position in `weighed`, from 0. */
  picked: z.number().int(),
});

export const studyDraftSchema = z.object({
  title: line(150),
  inShort: z.object({ problem: line(500), proposal: line(500), firstResult: line(500) }),
  problem: z.object({
    headline: line(160),
    paragraphs: list(line(1200), 4),
    facts: list(line(400), 6),
    whoFeelsIt: line(500),
    mayCost: line(700),
  }),
  whyThis: z.object({ headline: line(160), text: line(900) }),
  whyMe: z.object({
    headline: line(160),
    proofs: list(
      z.object({ did: line(400), figure: line(60).nullable(), helpsHere: line(500) }),
      4,
    ),
  }),
  options: z.object({
    headline: line(160),
    items: list(
      z.object({
        name: line(100),
        what: line(500),
        gives: line(300),
        costs: line(300),
        why: line(400),
        isPicked: z.boolean(),
      }),
      4,
    ),
  }),
  plan: z.object({
    headline: line(160),
    phases: list(
      z.object({
        fromWeek: z.number(),
        toWeek: z.number(),
        name: line(80),
        actions: list(line(400), 5),
        byThen: line(400),
      }),
      6,
    ),
  }),
  firstWeek: list(line(400), 6),
  measures: z.object({
    headline: line(160),
    items: list(
      z.object({
        kind: z.enum(['main', 'supporting', 'guard']),
        name: line(100),
        counts: line(400),
        where: line(200),
        often: line(80),
      }),
      5,
    ),
  }),
  risks: list(z.object({ risk: line(400), answer: line(500) }), 4),
  needs: list(line(300), 5),
  impact: z.object({ headline: line(160), text: line(900) }),
  questions: list(line(300), 5),
});
export type StudyDraft = z.infer<typeof studyDraftSchema>;

/** Three topics are weighed in the open and one is taken. Short: they are a choice, not a text. */
export const TOPICS_BRIEF = [
  '"topics": three different topics for the case study, each a problem this company probably has now.',
  '"title" says the idea in at most 10 words. "because" is one sentence naming the line of the sources and the result in',
  'the profile that meet in it. Judge honestly how well it fits the company (its own product, customers or news), the role',
  '(its owner could act on it) and the candidate (they have done something like it). "picked" is the position, from 0, of the',
  'one topic that is strongest on all three. Do not pick what the company has clearly solved or what needs access nobody new has.',
].join(' ');

const RULES = [
  'It is read by the person who would hire them, who knows the company far better than you do. It must read like the work of',
  'a strong operator: specific, honest about what is not known, nothing padded. 1000 to 1250 words in all. Headlines are',
  'full thoughts of at most 12 words that say the point, never a label. No idea is said twice.',
  '"title": the idea in at most 10 words.',
  '"inShort": three single sentences: the problem, the proposal ("I would…"), and the first result to look for and when.',
  '"problem": 1 or 2 short paragraphs on what probably goes wrong, told through one real moment of one real kind of',
  'person. It is the candidate’s reading from outside: use "could", "may" or "I think". "facts": 2 to 4 sentences, each',
  'one fact from the sources that points to the problem, close to the source’s wording. "whoFeelsIt": who, and when.',
  '"mayCost": what it may cost, in words and without any number.',
  '"whyThis": why this problem, and not another, is the one for the person who does this work to take first.',
  '"whyMe": 2 or 3 proofs. "did": one sentence starting "At <employer>, I…" with one result from the profile and its real',
  'numbers. "figure": the few words of that sentence that hold the number, copied exactly ("31% to 22%"), or null.',
  '"helpsHere": which part of this problem it prepares them for, as a plan ("I would use…"), with no new fact.',
  '"options": 3 real choices, exactly one with "isPicked" true. "name": 2 to 6 words. "why": why it is or is not first.',
  '"plan": 3 to 5 phases inside weeks 1 to 12, in order. "name": 2 to 5 words. "actions": 2 or 3, each starting with a verb,',
  'saying what is made or changed, with whom. "byThen": what exists or is decided at the end that did not exist before.',
  '"firstWeek": 3 to 5 actions concrete enough to do on Monday.',
  '"measures": one "main", 1 or 2 "supporting" and one "guard" that would show harm. "counts": exactly what is counted, over',
  'what. "where": the system or table it would come from. "often": how often it is looked at. Never write a starting number or a target.',
  '"risks": 2 or 3, each something that could really sink this plan, with "could" or "might", and what the candidate would do.',
  '"needs": 2 to 4 things or people needed from the company. "impact": what is different for the customer and the company',
  'if it works, in words. "questions": 2 to 4 that only somebody inside can answer and whose answer would change the plan.',
  'Facts about the past, the company or results stand only in "facts" and "did", one to a sentence. Everywhere else write',
  'proposals and readings: no percentages, amounts or dates, no statement of what the company has, does or lacks.',
  'Each sentence must make sense if the one before it is taken out.',
].join(' ');

export const studyBrief = (lens: LensKey): string =>
  `"caseStudy": the case study, about the picked topic. ${RULES} The kind of work: ${lensGuide(lens)}`;

/** One line, and no long dashes: they are never written in this product. */
const tidy = (text: string) =>
  text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

export const tidyTitle = tidy;

const at = (key: LineKey, text: string): StudyLine => ({ key, text: tidy(text) });

export function composeStudy(
  draft: StudyDraft,
  lens: LensKey,
  /** `isDirect`: no job is posted, so nothing may speak of a role. */
  { madeFor, isDirect = false }: { madeFor: string; isDirect?: boolean },
): Study {
  // Exactly one is picked, whatever the answer says.
  const picked = Math.max(
    0,
    draft.options.items.findIndex((item) => item.isPicked),
  );
  const options = [...draft.options.items];
  const [first] = options.splice(picked, 1);
  const phases = draft.plan.phases
    .map((phase) => ({ ...phase, weeks: weekSpan(phase.fromWeek, phase.toWeek) }))
    .sort((a, b) => a.weeks[0] - b.weeks[0] || a.weeks[1] - b.weeks[1]);
  const order = { main: 0, supporting: 1, guard: 2 } as const;
  const key = { main: 'main', supporting: 'support', guard: 'guard' } as const;

  const parts: Record<StudyKind, { headline?: string; lines: StudyLine[] }> = {
    summary: {
      lines: [
        at('problem', draft.inShort.problem),
        at('proposal', draft.inShort.proposal),
        at('first', draft.inShort.firstResult),
      ],
    },
    problem: {
      headline: draft.problem.headline,
      lines: [
        ...draft.problem.paragraphs.map((text) => at('text', text)),
        ...draft.problem.facts.map((text) => at('fact', text)),
        at('who', draft.problem.whoFeelsIt),
        at('cost', draft.problem.mayCost),
      ],
    },
    fit: { headline: draft.whyThis.headline, lines: [at('text', draft.whyThis.text)] },
    proof: {
      headline: draft.whyMe.headline,
      lines: draft.whyMe.proofs.flatMap((proof) => [
        at('did', proof.did),
        ...(proof.figure ? [at('figure', proof.figure)] : []),
        at('here', proof.helpsHere),
      ]),
    },
    options: {
      headline: draft.options.headline,
      lines: [...(first ? [first] : []), ...options].flatMap((item, index) => [
        at(index === 0 ? 'picked' : 'other', item.name),
        at('what', item.what),
        at('gain', item.gives),
        at('price', item.costs),
        at('why', item.why),
      ]),
    },
    plan: {
      headline: draft.plan.headline,
      lines: phases.flatMap((phase) => [
        { ...at('step', phase.name), weeks: phase.weeks },
        ...phase.actions.map((text) => at('do', text)),
        at('outcome', phase.byThen),
      ]),
    },
    week: { lines: draft.firstWeek.map((text) => at('do', text)) },
    measures: {
      headline: draft.measures.headline,
      lines: [
        ...[...draft.measures.items]
          .sort((a, b) => order[a.kind] - order[b.kind])
          .flatMap((item) => [
            at(key[item.kind], item.name),
            at('counts', item.counts),
            at('where', item.where),
            at('often', item.often),
          ]),
        at('start', STARTING_POINT),
      ],
    },
    risks: {
      lines: draft.risks.flatMap((item) => [at('risk', item.risk), at('answer', item.answer)]),
    },
    needs: { lines: draft.needs.map((text) => at('need', text)) },
    impact: { headline: draft.impact.headline, lines: [at('text', draft.impact.text)] },
    questions: { lines: draft.questions.map((text) => at('question', text)) },
  };
  return {
    madeFor: tidy(madeFor),
    sections: STUDY_KINDS.map((kind) => ({
      kind,
      name: kind === 'fit' && isDirect ? 'Why this, for you' : partName(lens, kind),
      // A full stop at the end of a headline is dropped, as in every heading here.
      headline: parts[kind].headline ? tidy(parts[kind].headline).replace(/\.$/, '') : null,
      lines: parts[kind].lines,
    })),
  };
}

// ---------------------------------------------------------------------------
// The topics, as they are kept with the pitch
// ---------------------------------------------------------------------------

const MAX_TOPICS = 3;
/** Always read through this: what is stored may be older than the code. */
export const storedTopicsSchema = z
  .object({ weighed: z.array(topicSchema), picked: z.number().int().min(0) })
  .nullable()
  .catch(null);
export type StudyTopics = NonNullable<z.infer<typeof storedTopicsSchema>>;

export function topicsToKeep(draft: z.infer<typeof topicsDraftSchema>): StudyTopics {
  const picked = draft.weighed[draft.picked] ?? draft.weighed[0];
  const others = draft.weighed.filter((topic) => topic !== picked);
  const kept = [...(picked ? [picked] : []), ...others].slice(0, MAX_TOPICS);
  return {
    weighed: kept.map((topic) => ({
      ...topic,
      title: tidy(topic.title),
      because: tidy(topic.because),
    })),
    picked: 0,
  };
}
