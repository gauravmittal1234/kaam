import { KIND_NAMES, type StudyKind } from './grammar';

/**
 * A sales plan and an engineering plan are not the same document with other nouns. The kind of
 * work is read from the title here, in code, so that the AI is told about one kind only and
 * nothing is paid for choosing it.
 */

export const LENSES = [
  'product',
  'engineering',
  'data',
  'design',
  'marketing',
  'sales',
  'support',
  'operations',
  'finance',
  'hr',
  'general',
] as const;
export type LensKey = (typeof LENSES)[number];

interface Lens {
  /** What a strong person in this work weighs, does and counts. For the prompt. */
  guide: string;
  /** The names of the parts where this work says it another way. */
  names?: Partial<Record<StudyKind, string>>;
}

const LENS: Record<LensKey, Lens> = {
  product: {
    guide:
      'Product. The topic is one user moment that goes wrong or is missed. Options are bets with different size and certainty. The plan goes from watching users, to the smallest thing worth shipping, to deciding with a test. Measures are user behaviour, with a guard against harm elsewhere.',
    names: { options: 'Bets I weighed' },
  },
  engineering: {
    guide:
      'Engineering. The topic is one weak point in a system: reliability, speed, cost, safety of change or time to ship. Options are designs, with their failure modes and what they cost to run. The plan goes from measuring and reproducing, to a small change behind a switch, to rolling out in steps with a way back. Measures are service levels, error rates, time and cost. Risks are what breaks and how it is undone.',
    names: { options: 'Designs I weighed', plan: 'The build', risks: 'What could break' },
  },
  data: {
    guide:
      'Data. The topic is one decision that is made today without the right number, or with one nobody trusts. Options are ways to answer it, from a query to a model. The plan goes from the decision and its owner, to a trusted definition, to a first answer in use. Measures are decisions changed and trust in the number, never dashboards made.',
  },
  design: {
    guide:
      'Design. The topic is one moment where people hesitate, get lost or make mistakes. Options are directions that differ in what the person has to do. The plan goes from watching people, to rough versions put in front of them, to a finished flow handed over with its rules. Measures are tasks finished, mistakes and time, with a guard for access and consistency.',
    names: { options: 'Directions I weighed' },
  },
  marketing: {
    guide:
      'Marketing. The topic is one audience and the one thing it does not yet know or believe. Options are channels or messages, with what each costs and how soon it answers. The plan goes from talking to that audience, to one message tried small, to spending more only on what worked. Measures are qualified interest and what it costs, with a guard on quality. Say what would make you stop.',
    names: { options: 'Bets I weighed', plan: 'The campaign' },
  },
  sales: {
    guide:
      'Sales. The topic is one segment, account type or stage of the sale that is worth winning first. Options are segments or motions, with the length of the sale and who decides. The plan is a territory plan: who to call first and why them, what the first conversation asks, how a deal moves to the next stage, what gets written down for the next seller. Measures are conversations with the right person, deals moving a stage and deals won, with a guard on discounts or customers who leave.',
    names: { options: 'Segments I weighed', plan: 'The first 90 days' },
  },
  support: {
    guide:
      'Customer support or success. The topic is one reason customers write in, get stuck or leave. Options fix it at different places: the answer, the process or the product. The plan goes from reading real conversations, to one better answer or habit, to closing the cause with the product team. Measures are problems solved the first time and customers who stay, with a guard on the time a person waits.',
  },
  operations: {
    guide:
      'Operations. The topic is one flow where time, stock, money or handovers are lost. Options are changes to the process, the people or the tool. The plan goes from walking the flow end to end, to one site, shift or team, to a standard others can run without you. Measures are time, cost and errors for each unit, with a guard on quality and on the people doing the work.',
    names: { plan: 'The rollout' },
  },
  finance: {
    guide:
      'Finance. The topic is one place where cash, margin, risk or a slow close hurts decisions. Options differ in control, effort and speed. The plan goes from tying the numbers to their source, to one cycle run the new way beside the old, to a routine with an owner. Measures are days, accuracy and cash, with a guard on control and audit.',
    names: { options: 'Routes I weighed' },
  },
  hr: {
    guide:
      'People and hiring. The topic is one moment in how people are found, start, grow or leave. Options differ in who has to change what they do. The plan goes from listening to managers and staff, to one team, to a habit managers keep. Measures are time, acceptance, staying and what people say, with a guard on fairness.',
    names: { options: 'Routes I weighed' },
  },
  general: {
    guide:
      'Use the words and measures that people in this line of work use. The plan goes from finding out, to a small first version, to a way of working others can keep.',
  },
};

/** First match wins, so what looks like another kind of work stands before it. */
const TITLES: [LensKey, RegExp][] = [
  ['hr', /\b(hr|human resources|people (partner|operations|ops|team)|talent|recruit\w*)\b/],
  ['marketing', /\b(marketing|growth|brand|content|seo|communications|demand gen\w*|community)\b/],
  ['design', /\b(design(er)?|ux|ui|user experience|user research\w*|creative)\b/],
  [
    'sales',
    /\b(sales|account (executive|manager)|business development|bdr|sdr|partnerships?|revenue|pre-?sales)\b/,
  ],
  [
    'support',
    /\b(customer (success|support|experience|service|care)|support|onboarding|implementation)\b/,
  ],
  [
    'finance',
    /\b(financ\w*|account(ant|ing|s)|controller|tax|treasury|audit\w*|fp&a|payroll|collections|credit)\b/,
  ],
  [
    'data',
    /\b(data (scien\w*|analy\w*)|analytics|analyst|machine learning|business intelligence)\b/,
  ],
  [
    'engineering',
    /\b(engineer\w*|developer|sde|swe|architect|devops|sre|qa|programmer|cto|tech(nical)? lead)\b/,
  ],
  ['product', /\b(product|apm|gpm)\b/],
  [
    'operations',
    /\b(operations|ops|program(me)? manager|project manager|chief of staff|strategy|supply chain|logistics|procurement|warehouse|fleet)\b/,
  ],
];

export function lensOf(title: string): LensKey {
  const text = title.toLowerCase();
  return TITLES.find(([, words]) => words.test(text))?.[0] ?? 'general';
}

export const lensGuide = (lens: LensKey): string => LENS[lens].guide;
export const partName = (lens: LensKey, kind: StudyKind): string =>
  LENS[lens].names?.[kind] ?? KIND_NAMES[kind][0];
