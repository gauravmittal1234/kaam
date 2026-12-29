import { paragraphsOf, sentencesOf } from './sentences';

/**
 * The case study as a document with parts, kept as plain text.
 *
 * It lives in the same `body` as before and not in a column of its own: that text is what is
 * hashed when a pitch is approved, checked sentence by sentence, copied to the hiring team and
 * to the public page, and kept in the version history. One text, one truth, and an older case
 * study is simply a body without these marks.
 *
 *     For: Tidewater Pay, Senior Product Manager
 *
 *     ## The problem: Repeat buyers start from zero
 *     Fact: More than 12,000 merchants use Tidewater checkout.
 *     Read at: tidewater.example
 *
 * A part is `## name` or `## name: headline`. Under it each line is a paragraph or `Label: text`.
 * No word is lost in either direction: a line that fits nothing is a paragraph.
 */

export const STUDY_KINDS = [
  'summary',
  'problem',
  'fit',
  'proof',
  'options',
  'plan',
  'week',
  'measures',
  'risks',
  'needs',
  'impact',
  'questions',
] as const;
export type StudyKind = (typeof STUDY_KINDS)[number];

/** The first name is the usual one; the others belong to one kind of work (`lens.ts`). */
export const KIND_NAMES: Record<StudyKind, readonly [string, ...string[]]> = {
  summary: ['In short'],
  problem: ['The problem'],
  fit: ['Why this, for this role', 'Why this, for you'],
  proof: ['Why me'],
  options: [
    'Options I weighed',
    'Bets I weighed',
    'Designs I weighed',
    'Directions I weighed',
    'Segments I weighed',
    'Routes I weighed',
  ],
  plan: ['The plan', 'The build', 'The campaign', 'The rollout', 'The first 90 days'],
  week: ['My first week'],
  measures: ['How we would know'],
  risks: ['What could go wrong', 'What could break'],
  needs: ['What I would need from you'],
  impact: ['If it works'],
  questions: ['What I would ask you'],
};

export type LineKey =
  | 'text'
  | 'problem'
  | 'proposal'
  | 'first'
  | 'fact'
  | 'source'
  | 'who'
  | 'cost'
  | 'did'
  | 'figure'
  | 'here'
  | 'picked'
  | 'other'
  | 'what'
  | 'gain'
  | 'price'
  | 'why'
  | 'step'
  | 'do'
  | 'outcome'
  | 'main'
  | 'support'
  | 'guard'
  | 'counts'
  | 'where'
  | 'often'
  | 'start'
  | 'risk'
  | 'answer'
  | 'need'
  | 'question';

/** What each line is called in the text, by part. `step` is written "Weeks 1 to 2" instead. */
export const LABELS: Record<StudyKind, Partial<Record<LineKey, string>>> = {
  summary: { problem: 'Problem', proposal: 'Proposal', first: 'First result to look for' },
  problem: {
    fact: 'Fact',
    source: 'Read at',
    who: 'Who feels it',
    cost: 'What it may cost, as I read it',
  },
  fit: {},
  proof: { did: 'Done before', figure: 'In figures', here: 'Why it helps here' },
  options: {
    picked: 'Picked',
    other: 'Not first',
    what: 'What it is',
    gain: 'What it gives',
    price: 'What it costs',
    why: 'Why',
  },
  plan: { do: 'Do', outcome: 'By then' },
  week: { do: 'Do' },
  measures: {
    main: 'Main measure',
    support: 'Supporting measure',
    guard: 'Guard measure',
    counts: 'What it counts',
    where: 'Where the number comes from',
    often: 'How often',
    start: 'Starting points and targets',
  },
  risks: { risk: 'Risk', answer: 'What I would do' },
  needs: { need: 'Need' },
  impact: {},
  questions: { question: 'Question' },
};

/** The lines that begin an item of a part. What follows belongs to it until the next. */
const STARTS: Partial<Record<StudyKind, LineKey[]>> = {
  proof: ['did'],
  options: ['picked', 'other'],
  plan: ['step'],
  measures: ['main', 'support', 'guard'],
  risks: ['risk'],
};
/** An item without one of these says too little to stand. */
const ITEM_NEEDS: Partial<Record<StudyKind, LineKey[]>> = {
  options: ['what'],
  plan: ['do'],
  measures: ['counts'],
  risks: ['answer'],
};

export interface StudyLine {
  key: LineKey;
  text: string;
  /** Of a `step`: first and last week. */
  weeks?: [number, number];
}
export interface StudySection {
  kind: StudyKind;
  /** As written: one of `KIND_NAMES`. */
  name: string;
  headline: string | null;
  lines: StudyLine[];
}
export interface Study {
  /** The company and the role, written by the program from what is stored. */
  madeFor: string | null;
  sections: StudySection[];
}

/** Written by the program under every table of measures. No number is ever promised here. */
export const STARTING_POINT = 'Set together in week 1, from your own data.';

/** A quarter: the longest plan that is drawn. */
export const MAX_WEEKS = 13;
const FOR = 'For: ';
const HEAD = /^## (.+)$/;
const WEEKS = /^Weeks? (\d{1,2})(?: to (\d{1,2}))?: (.+)$/;

const NAMES: [string, StudyKind][] = STUDY_KINDS.flatMap((kind) =>
  KIND_NAMES[kind].map((name): [string, StudyKind] => [name, kind]),
);

function headOf(line: string): Omit<StudySection, 'lines'> | null {
  const text = HEAD.exec(line)?.[1]?.trim();
  if (!text) return null;
  for (const [name, kind] of NAMES) {
    if (text === name) return { kind, name, headline: null };
    if (text.startsWith(`${name}: `)) {
      return { kind, name, headline: text.slice(name.length + 2).trim() || null };
    }
  }
  return null;
}

const week = (value: number) => Math.min(MAX_WEEKS, Math.max(1, Math.round(value)));
export const weekSpan = (from: number, to: number): [number, number] => {
  const first = week(from);
  return [first, Math.max(first, week(to))];
};
/** "Weeks 1 to 2", "Week 3". */
export const weeksText = ([from, to]: [number, number]): string =>
  from === to ? `Week ${from}` : `Weeks ${from} to ${to}`;

function lineOf(kind: StudyKind, raw: string): StudyLine {
  if (kind === 'plan') {
    const step = WEEKS.exec(raw);
    if (step) {
      const from = Number(step[1]);
      return {
        key: 'step',
        text: step[3] as string,
        weeks: weekSpan(from, Number(step[2] ?? from)),
      };
    }
  }
  for (const [key, label] of Object.entries(LABELS[kind])) {
    if (raw.startsWith(`${label}: `)) {
      return { key: key as LineKey, text: raw.slice(label.length + 2).trim() };
    }
  }
  return { key: 'text', text: raw };
}

/** Null: an older case study, or one the candidate wrote as plain text. */
export function parseStudy(body: string): Study | null {
  const study: Study = { madeFor: null, sections: [] };
  const lines = paragraphsOf(body);
  if (!lines.some((line) => headOf(line))) return null;
  for (const line of lines) {
    const head = headOf(line);
    if (head) {
      study.sections.push({ ...head, lines: [] });
      continue;
    }
    const section = study.sections.at(-1);
    if (section) section.lines.push(lineOf(section.kind, line));
    else if (line.startsWith(FOR)) study.madeFor = line.slice(FOR.length);
    // Words before the first part are kept, as the first thing read.
    else {
      study.sections.push({
        kind: 'summary',
        name: KIND_NAMES.summary[0],
        headline: null,
        lines: [{ key: 'text', text: line }],
      });
    }
  }
  return study;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

function printLine(kind: StudyKind, line: StudyLine): string {
  const text = oneLine(line.text);
  if (line.key === 'step') return `${weeksText(line.weeks ?? [1, 1])}: ${text}`;
  const label = LABELS[kind][line.key];
  if (label) return `${label}: ${text}`;
  // Typed marks must not turn a paragraph into a part of the document.
  return text.replace(/^#+\s*/, '');
}

export function printStudy(study: Study): string {
  const parts = study.sections.map((section) =>
    [
      `## ${section.name}${section.headline ? `: ${oneLine(section.headline)}` : ''}`,
      ...section.lines
        .filter((line) => line.text.trim() !== '')
        .map((line) => printLine(section.kind, line)),
    ].join('\n'),
  );
  return [...(study.madeFor ? [FOR + oneLine(study.madeFor)] : []), ...parts].join('\n\n');
}

/** For a reader that shows plain text: the same words without the marks. */
export const plainStudy = (body: string): string =>
  parseStudy(body) ? body.replace(/^## /gm, '') : body;

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export type StudyItem = StudyLine[];

/** The lines of a part before its first item, and its items. */
export function itemsOf(section: StudySection): { lead: StudyLine[]; items: StudyItem[] } {
  const starts = STARTS[section.kind] ?? [];
  const lead: StudyLine[] = [];
  const items: StudyItem[] = [];
  for (const line of section.lines) {
    // Not of any one measure.
    if (line.key === 'start') lead.push(line);
    else if (starts.includes(line.key)) items.push([line]);
    else (items.at(-1) ?? lead).push(line);
  }
  return { lead, items };
}

export const textOf = (lines: StudyLine[], key: LineKey): string | null =>
  lines.find((line) => line.key === key)?.text ?? null;
export const textsOf = (lines: StudyLine[], key: LineKey): string[] =>
  lines.filter((line) => line.key === key).map((line) => line.text);
export const sectionOf = (study: Study, kind: StudyKind): StudySection | null =>
  study.sections.find((section) => section.kind === kind) ?? null;

export interface StudyFact {
  text: string;
  /** Where it was read, as the program noted it after the check. */
  source: string | null;
}
export function factsOf(section: StudySection): StudyFact[] {
  const facts: StudyFact[] = [];
  for (const line of section.lines) {
    if (line.key === 'fact') facts.push({ text: line.text, source: null });
    const last = facts.at(-1);
    if (line.key === 'source' && last) last.source = line.text;
  }
  return facts;
}

export interface StudyStep {
  weeks: [number, number];
  name: string;
  actions: string[];
  outcome: string | null;
}
export const stepsOf = (section: StudySection): StudyStep[] =>
  itemsOf(section).items.map((item) => ({
    weeks: item[0]?.weeks ?? [1, 1],
    name: item[0]?.text ?? '',
    actions: textsOf(item, 'do'),
    outcome: textOf(item, 'outcome'),
  }));

// ---------------------------------------------------------------------------
// The claims check
// ---------------------------------------------------------------------------

/**
 * What a sentence is, said to the check beside it. A plan is a plan and a reading is a reading:
 * without this, "A baseline both teams trust" is taken for something that already exists. It never
 * excuses a sentence from the check: a fact in a plan is still a fact.
 */
export type UnitTag = 'plan' | 'reading' | null;

export interface StudyUnit {
  text: string;
  tag: UnitTag;
  /** A name or a few words in a table, not a sentence. */
  isName: boolean;
}

const READING: LineKey[] = ['who', 'cost'];
const FACTS: LineKey[] = ['fact', 'did'];
const NAMED: LineKey[] = ['picked', 'other', 'step', 'main', 'support', 'guard', 'where', 'often'];
/** Written or proved by the program: see `settle`. */
const OURS: LineKey[] = ['source', 'figure', 'start'];

function tagOf(kind: StudyKind, key: LineKey): UnitTag {
  if (FACTS.includes(key)) return null;
  if (READING.includes(key) || kind === 'problem' || kind === 'fit') return 'reading';
  if (kind === 'summary') return key === 'problem' || key === 'text' ? 'reading' : 'plan';
  return 'plan';
}

/** Every sentence a person wrote or the AI drafted, in reading order. */
export function studyUnits(study: Study): StudyUnit[] {
  return study.sections.flatMap((section) => [
    ...(section.headline
      ? [
          {
            text: section.headline,
            tag: tagOf(section.kind, 'text'),
            isName: false,
          },
        ]
      : []),
    ...section.lines
      .filter((line) => !OURS.includes(line.key))
      .flatMap((line) =>
        sentencesOf(line.text).map((text) => ({
          text,
          tag: tagOf(section.kind, line.key),
          isName: NAMED.includes(line.key),
        })),
      ),
  ]);
}

const fold = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Puts right what the program answers for, whoever wrote the text: a figure stands only when the
 * sentence it is taken from says it, a source only when `sourceOf` knows it for that sentence.
 */
export function settle(study: Study, sourceOf: (sentence: string) => string | null): Study {
  return {
    ...study,
    sections: study.sections.map((section) => {
      let said = '';
      const lines = section.lines.flatMap((line): StudyLine[] => {
        if (line.key === 'source') return [];
        if (line.key === 'start') return [{ ...line, text: STARTING_POINT }];
        if (line.key === 'did') said = fold(line.text);
        if (line.key === 'figure') return said.includes(fold(line.text)) ? [line] : [];
        if (line.key === 'fact') {
          const source = sourceOf(line.text);
          return source ? [line, { key: 'source', text: source }] : [line];
        }
        return [line];
      });
      return { ...section, lines };
    }),
  };
}

/** A part stands only while it still says something whole. */
function wholeSection(section: StudySection): StudySection | null {
  const needs = ITEM_NEEDS[section.kind] ?? [];
  const has = (item: StudyItem, key: LineKey) => item.some((line) => line.key === key);
  if (STARTS[section.kind]) {
    const { lead, items } = itemsOf(section);
    const kept = items.filter((item) => needs.every((key) => has(item, key)));
    // What was left of an item whose first line went would read as part of the one before it.
    const words = lead.filter((line) => line.key === 'text' || line.key === 'start');
    const least = section.kind === 'options' || section.kind === 'plan' ? 2 : 1;
    if (kept.length < least) return null;
    if (section.kind === 'options' && !kept.some((item) => item[0]?.key === 'picked')) return null;
    const start = words.filter((line) => line.key === 'start');
    return {
      ...section,
      lines: [...words.filter((line) => line.key === 'text'), ...kept.flat(), ...start],
    };
  }
  const isThere = section.lines.some((line) => line.key !== 'source');
  return isThere ? section : null;
}

/** The study without these sentences, and without any part or item that they leave broken. */
export function withoutSentences(study: Study, remove: string[]): Study {
  const gone = new Set(remove);
  const clean = (text: string) =>
    sentencesOf(text)
      .filter((sentence) => !gone.has(sentence))
      .join(' ');
  const sections = study.sections.flatMap((section) => {
    let isDropped = false;
    const starts = STARTS[section.kind] ?? [];
    const lines = section.lines.flatMap((line): StudyLine[] => {
      if (line.key === 'start') return [line];
      const text = OURS.includes(line.key) ? line.text : clean(line.text);
      // An item goes with the line that begins it, a source with its fact.
      if (starts.includes(line.key) || line.key === 'fact') isDropped = text === '';
      else if (starts.length > 0 || line.key === 'source') {
        if (isDropped) return [];
      }
      return text === '' ? [] : [{ ...line, text }];
    });
    const headline =
      section.headline && !gone.has(section.headline) ? clean(section.headline) || null : null;
    const whole = wholeSection({ ...section, headline, lines });
    return whole ? [whole] : [];
  });
  return withSummary({ ...study, sections });
}

/** A line taken out of the summary is said again with a sentence that is still further down. */
function withSummary(study: Study): Study {
  const at = study.sections.findIndex((section) => section.kind === 'summary');
  const summary = study.sections[at];
  if (!summary) return study;
  const problem = sectionOf(study, 'problem');
  const options = sectionOf(study, 'options');
  const picked = options && itemsOf(options).items.find((item) => item[0]?.key === 'picked');
  const spare: Partial<Record<LineKey, string | null | undefined>> = {
    problem: problem && sentencesOf(textOf(problem.lines, 'text') ?? '')[0],
    proposal: picked && textOf(picked, 'what'),
  };
  const lines = (['problem', 'proposal', 'first'] as const).flatMap((key): StudyLine[] => {
    const text = textOf(summary.lines, key) ?? spare[key];
    return text ? [{ key, text }] : [];
  });
  const others = summary.lines.filter((line) => line.key === 'text');
  const sections = [...study.sections];
  sections[at] = { ...summary, lines: [...others, ...lines] };
  return { ...study, sections };
}

/** Enough is left to send: a problem and a plan to solve it. */
export const isWholeStudy = (study: Study): boolean =>
  sectionOf(study, 'problem') !== null && sectionOf(study, 'plan') !== null;

const WORDS_A_MINUTE = 230;
export function minutesToRead(study: Study): number {
  const words = studyUnits(study).reduce((sum, unit) => sum + unit.text.split(' ').length, 0);
  return Math.max(1, Math.round(words / WORDS_A_MINUTE));
}
