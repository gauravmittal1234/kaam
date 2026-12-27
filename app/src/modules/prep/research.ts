import { getLogger } from '@/lib/logger';
import { indiaDate, writeDay } from '@/lib/india-time';
import { getPorts } from '@/ports/registry';
import { LlmError, type LlmErrorKind } from '@/ports/llm';
import type { WebSearchAnswer } from '@/ports/web-search';
import { cleanBrief } from './check';
import { briefBusinessSchema, briefNowSchema, type CompanyBrief, type PrepSource } from './types';

/**
 * What is publicly known about one company, with a source for every fact.
 *
 * Four questions are searched side by side, then put in order by two further calls that see
 * only what the searches found. What is sent: the company's name and website. Never anything
 * about the candidate, or which role they are after.
 */

const SEARCHES_PER_TOPIC = 5;
/** Facts with a source in one answer: a good one has 12 or more. */
const WELL_COVERED = 10;
const THIN = 6;
const countSourced = (text: string) =>
  text.split('\n').filter((line) => /\[\d+\]/.test(line)).length;
const AGAIN = new Set<LlmErrorKind>(['invalid_output', 'unavailable', 'rate_limited']);

const TOPICS = {
  business:
    'What the company sells, to whom, and how it makes money: its lines of business with their share of revenue, kinds of customers and named ones, how much comes from its largest customers, scale, where it operates, and its main competitors with how it differs from each.',
  numbers:
    'The money. If it is listed: revenue, operating profit (EBITDA), net profit and margins for the last three financial years and the latest quarter; revenue by segment; cash and debt; order book or guidance; what drove each change; and what analysts or management flag as risks. If it is private: funding rounds, investors, valuation, and revenue and profit or loss from filed accounts as the press reports them. Say which year each figure is for and whether it is for the group or one company.',
  now: 'What is happening now: dated news of the last six months; the projects under way, how far along they are and whether they are late; announced plans with their dates; and setbacks, disputes or open questions about them.',
  people:
    'The founders and top leadership: who they are, what they did before, what they say in public matters most to them now (interviews, investor calls, letters), and recent joins and exits. Then what candidates publicly report about its interviews: rounds, kinds of questions, how long it takes.',
} as const;
type Topic = keyof typeof TOPICS;

const searchRules = (today: string) =>
  [
    'You research one company for candidates who will be interviewed there. Use web search.',
    'Prefer the company’s own filings, exchange disclosures, annual report, investor calls and website, then established press.',
    'Report only what a source you found says, one fact to a sentence, with its date or period.',
    'Be specific: names, numbers, places, dates. No general advice and no filler.',
    'Say who a claim comes from when it is the company’s own. If sources disagree, say so. If something could not be found, say so plainly.',
    'Make sure every source is about this company and not another with a similar name.',
    'About people, report only their public, professional life: never family, health, religion or politics.',
    'Never guess whether somebody is a he or a she: use their name or "they".',
    'Do not copy sentences from a source: put them in your own words.',
    `Today is ${today}.`,
  ].join(' ');

const ORDER_RULES = [
  'You put research about one company in order for a candidate who will be interviewed there.',
  'The research is in the data sections, with a number such as [12] after what source 12 says.',
  'Use only what the research says. Never add a fact, a figure, a name or a date from memory, and never do a sum: every figure you write must appear in the research.',
  'Give every item the numbers of the sources that say it. An item without a source is thrown away.',
  'Put each fact in one or two plain sentences with its figures and period. Leave out anything that would be true of any company.',
  'Never write [12] or any other mark inside the text: sources go in "sources" only.',
  'Write all of a company’s money in one unit, the one its accounts are usually quoted in: ₹ crore for an Indian company, so ₹1,383.37 million is written ₹138.3 crore. That change of unit is the only sum allowed.',
  'Write about the company, never about the research: no "the sources do not say" and no "one account says". Where two sources disagree, use the company’s own filing; only a disagreement that matters goes in "gaps".',
  '"kind" says who is speaking: "reported" for filings, accounts and official records; "management" for what the company or its leaders say, plan or promise; "press" for journalists, analysts and candidates; "estimate" for somebody’s estimate.',
].join(' ');

const BUSINESS_PROMPT = [
  'Fill in these parts, the most useful in an interview first.',
  '"isRightCompany": false if the research may be about another company than the one named.',
  '"summary": two sentences on what it does and for whom.',
  '"thesis": the two or three sentences a well prepared candidate would say if asked "what is going on at this company now?": the main bet, what it depends on, and the tension in it.',
  '"business": 4 to 8 facts on how it makes money, customers and scale.',
  '"competitors": up to 5, each with how this company differs.',
  '"money": 4 to 9 facts: latest results, what drove them, cash and debt, funding, guidance.',
  '"moneyTable": figures over time, up to 4 periods from oldest to newest and up to 6 rows such as revenue, EBITDA, EBITDA margin and net profit, each value written as the research writes it, "–" where it is not given, with "unit" such as "₹ crore". Leave the lists empty if the research has figures for fewer than two periods.',
].join(' ');

const NOW_PROMPT = [
  'Fill in these parts, the most useful in an interview first.',
  '"news": up to 7 dated items of the last six months, each with why it matters to somebody joining now. "whyItMatters" is your reading, so it must follow from the research and hold no new fact.',
  '"projects": up to 6 that are under way or announced, with "state" from the research ("late" only if the research shows a missed or moved date) and "detail" on what is done, what is left and by when.',
  '"people": the founders and the leaders, up to 7: "background" is what they did before, "caresAbout" is what they say in public matters now. Leave either empty if the research does not say.',
  '"risks": 3 to 6 facts a careful candidate should know about: concentration, delays, losses, exits, disputes.',
  '"interviewReports": what candidates report about its interviews, each saying that it is anonymous and for which job if known.',
  '"gaps": up to 6 things worth knowing that the research did not find.',
].join(' ');

/** The four answers as one text, with their sources in one list. */
export function joinNotes(answers: Partial<Record<Topic, WebSearchAnswer>>): {
  notes: Partial<Record<Topic, string>>;
  sources: PrepSource[];
} {
  const sources: PrepSource[] = [];
  const numbers = new Map<string, number>();
  const notes: Partial<Record<Topic, string>> = {};
  for (const [topic, answer] of Object.entries(answers) as [Topic, WebSearchAnswer][]) {
    const inAll = answer.sources.map((source) => {
      const seen = numbers.get(source.url);
      if (seen !== undefined) return seen;
      const next = sources.push(source);
      numbers.set(source.url, next);
      return next;
    });
    notes[topic] = answer.text.replace(/\[(\d+)\]/g, (_mark, number: string) => {
      const next = inAll[Number(number) - 1];
      return next === undefined ? '' : `[${next}]`;
    });
  }
  return { notes, sources };
}

export async function researchCompanyOnline(
  company: { name: string; websiteDomain: string | null },
  options: { now: Date; signal?: AbortSignal },
): Promise<{ brief: CompanyBrief; sources: PrepSource[]; isPartial: boolean }> {
  const { llm, webSearch } = getPorts();
  const today = writeDay(indiaDate(options.now));
  const who = {
    label: 'company',
    text: `Name: ${company.name}\nWebsite: ${company.websiteDomain ?? 'not known'}`,
  };
  const topics = Object.keys(TOPICS) as Topic[];
  const look = (topic: Topic) =>
    webSearch.search({
      task: `prep.research.${topic}`,
      system: searchRules(today),
      question: `The company is named in the data section. Find: ${TOPICS[topic]}\n\nWrite 12 to 25 facts as short bullet points, the most useful in an interview first.`,
      data: [who],
      maxSearches: SEARCHES_PER_TOPIC,
      ...(options.signal ? { signal: options.signal } : {}),
    });
  const settled = await Promise.allSettled(
    topics.map((topic) =>
      look(topic).catch((error: unknown) => {
        const isWorthIt =
          error instanceof LlmError && AGAIN.has(error.kind) && !options.signal?.aborted;
        if (!isWorthIt) throw error;
        return look(topic);
      }),
    ),
  );
  const answers: Partial<Record<Topic, WebSearchAnswer>> = {};
  const failed: unknown[] = [];
  settled.forEach((result, at) => {
    const topic = topics[at] as Topic;
    if (result.status === 'fulfilled') answers[topic] = result.value;
    else failed.push(result.reason);
  });
  // One that failed gets a second chance; one still missing on the page. More than that is not a brief worth keeping.
  if (failed.length > 1) throw failed[0];
  if (failed.length === 1) getLogger().warn('prep.topic_failed', { err: failed[0] });

  // One thin answer about a company the press covers well was a poor search: worth a second.
  const linesIn = (topic: Topic) => countSourced(answers[topic]?.text ?? '');
  if (topics.filter((topic) => linesIn(topic) >= WELL_COVERED).length >= 2) {
    await Promise.all(
      topics
        .filter((topic) => answers[topic] && linesIn(topic) < THIN)
        .map(async (topic) => {
          const second = await look(topic).catch(() => undefined);
          if (second && countSourced(second.text) > linesIn(topic)) answers[topic] = second;
        }),
    );
  }

  const { notes, sources } = joinNotes(answers);
  const data = [
    who,
    ...topics.flatMap((topic) => {
      const text = notes[topic];
      return text === undefined ? [] : [{ label: `research_${topic}`, text }];
    }),
  ];
  const system = `${ORDER_RULES} Today is ${today}.`;
  const [business, now] = await Promise.all([
    llm.generateStructured({
      task: 'prep.brief.business',
      quality: 'fast',
      system,
      prompt: BUSINESS_PROMPT,
      data,
      schema: briefBusinessSchema,
      maxOutputTokens: 9000,
    }),
    llm.generateStructured({
      task: 'prep.brief.now',
      quality: 'fast',
      system,
      prompt: NOW_PROMPT,
      data,
      schema: briefNowSchema,
      maxOutputTokens: 9000,
    }),
  ]);
  const missing = topics.filter((topic) => answers[topic] === undefined);
  const cleaned = cleanBrief({ ...business, ...now }, Object.values(notes).join('\n'), sources);
  if (missing.length > 0) {
    cleaned.brief.gaps.unshift(
      `One of our four searches did not work this time (${missing.join(', ')}), so that part may be thin.`,
    );
  }
  return { ...cleaned, isPartial: missing.length > 0 };
}
