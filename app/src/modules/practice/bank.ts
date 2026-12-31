import type { RoleType } from '@/modules/funnel/rates';
import type { AskedKind, PracticeKind } from './types';

/**
 * Questions for practice when there is no preparation behind it, and for the kinds a
 * preparation leaves out. Written by us, in the words an interviewer would use, each with what
 * they listen for and a shape for the answer. No company or person is named.
 */

export interface BankQuestion {
  /** Stays the same for good: it is stored with each answer. */
  key: string;
  kind: AskedKind;
  question: string;
  /** What the interviewer is listening for. */
  listens: string;
  /** A shape for the answer, in the order to say it. */
  shape: [string, string, string];
}

type Written = [question: string, listens: string, a: string, b: string, c: string];
const make = (kind: AskedKind, name: string, all: Written[]): BankQuestion[] =>
  all.map(([question, listens, ...shape], index) => ({
    key: `bank:${name}:${index + 1}`,
    kind,
    question,
    listens,
    shape,
  }));

const COMMON: BankQuestion[] = [
  ...make('intro', 'intro', [
    [
      'Tell me about yourself.',
      'Whether you can pick what matters for this job and leave out the rest.',
      'What you do now, in one sentence',
      'Two things you did that matter for this job',
      'Why you are looking, and why here',
    ],
    [
      'Walk me through your resume.',
      'A thread that runs through your moves, not a list of dates.',
      'Where you started, in one line',
      'What each move gave you',
      'What you want next and why it follows',
    ],
  ]),
  ...make('cv', 'cv', [
    [
      'What is the piece of work you are most proud of?',
      'What you did yourself, and what came of it.',
      'What was wrong before, in one or two sentences',
      'What you did, step by step, with "I"',
      'What changed, with a number if you have one',
    ],
    [
      'Tell me about a time you improved something that was not working.',
      'That you find the cause before you start fixing.',
      'How you noticed, and how bad it was',
      'What you tried and why you chose it',
      'What it is like now',
    ],
    [
      'What does a normal week look like in your job today?',
      'What you really own, compared with what you help with.',
      'What you are answerable for',
      'Where most of the time goes',
      'One thing you changed about how it runs',
    ],
    [
      'Why are you leaving where you are now?',
      'A reason that points forward, said without bitterness.',
      'One thing you gained there',
      'What you want that it cannot give',
      'How this job gives it',
    ],
  ]),
  ...make('behaviour', 'behaviour', [
    [
      'Tell me about a time you disagreed with your manager.',
      'That you can disagree with reasons and still get the work done.',
      'What the decision was and what you thought',
      'How you raised it, and with what',
      'What was decided, and how you worked with it',
    ],
    [
      'Tell me about something that went wrong and was your fault.',
      'That you own it plainly and that something changed after it.',
      'What happened, without excuses',
      'What you did in the first hours',
      'What you do differently since',
    ],
    [
      'How do you decide what to do first when everything is urgent?',
      'A real way of choosing, shown on a real week.',
      'One week when this happened',
      'How you chose, and who you told',
      'What was late, and what came of it',
    ],
    [
      'Tell me about a time you had to win over someone who did not report to you.',
      'That you understand what the other person needs.',
      'Who it was, and why they said no',
      'What you found out they cared about',
      'What you agreed, and what it led to',
    ],
    [
      'Tell me about a time you had to learn something quickly.',
      'How you learn, not only that you did.',
      'What you did not know, and by when you needed it',
      'What you did on the first day',
      'What you could do at the end',
    ],
  ]),
  ...make('tough', 'tough', [
    [
      'What would your last manager say you need to work on?',
      'An honest answer about something real, and what you do about it.',
      'One real thing, said plainly',
      'When it got in the way',
      'What you do about it now',
    ],
    [
      'Why should we take you and not someone with more years?',
      'Confidence that rests on something you did.',
      'What this job needs most',
      'Where you did exactly that',
      'What you would do in the first month',
    ],
    [
      'Do you have any other offers or interviews going on?',
      'A straight answer that does not sound like a threat.',
      'Say yes or no, truthfully',
      'What you are choosing by',
      'Why this one interests you',
    ],
  ]),
  ...make('logistics', 'logistics', [
    [
      'What is your notice period, and can you join sooner?',
      'A clear number, and whether it can move.',
      'Your notice period in days',
      'Whether it can be bought out or shortened',
      'The earliest day you could start',
    ],
    [
      'What pay are you expecting?',
      'That you have thought about it and can say it calmly.',
      'A range, or ask for theirs first',
      'Fixed pay a year, so nothing is mixed up',
      'What else matters to you beside it',
    ],
    [
      'Are you fine with the location and coming to the office?',
      'No surprises later.',
      'Yes, no, or what would have to change',
      'How many days you can be there',
      'When you could move, if you need to',
    ],
  ]),
  ...make('company', 'company', [
    [
      'What do you look for in the next place you work?',
      'That your reasons fit a real place and not any place.',
      'Two things that matter to you',
      'When you had them, or missed them',
      'How you would check for them here',
    ],
    [
      'What questions do you have for me?',
      'That you did the reading and are choosing too.',
      'One about the work in the next months',
      'One about how success is judged',
      'One about the person asking',
    ],
  ]),
];

const ROLE: Record<RoleType, BankQuestion[]> = {
  product: make('role', 'product', [
    [
      'Pick a product you use every week. What would you change first, and why?',
      'That you start from a person and a problem, not from a feature.',
      'Who uses it, and for what',
      'The problem, and how you know it is one',
      'The change, and what you would measure',
    ],
    [
      'A number you own drops by a fifth overnight. What do you do?',
      'A calm order: is it real, where is it, what caused it.',
      'Check that the number itself is right',
      'Split it until you see where it fell',
      'What you do now, and what you do after',
    ],
    [
      'How do you decide what not to build?',
      'That you can say no with a reason others accept.',
      'What you weigh it by',
      'One thing you said no to',
      'How the people who asked took it',
    ],
    [
      'How would you spend your first 90 days here?',
      'That you listen before you change things, and still deliver something.',
      'Who you talk to and what you read first',
      'One small thing you would ship',
      'What you would have an opinion on by the end',
    ],
  ]),
  engineering: make('role', 'engineering', [
    [
      'Explain a system you built, as if I had never seen it.',
      'That you can choose the level, and know why it is built that way.',
      'What it does and for whom',
      'The main parts and how a request runs through',
      'One decision you would make again, and one you would not',
    ],
    [
      'Something is slow in production. How do you find out why?',
      'That you measure before you guess.',
      'What you look at first, and what it tells you',
      'How you narrow it to one place',
      'How you prove that the fix worked',
    ],
    [
      'Tell me about a bug that took you far too long.',
      'How you work when you are stuck.',
      'What you saw, and why it was hard',
      'What you tried that did not help',
      'What it was, and what you do since',
    ],
    [
      'How do you decide that code is good enough to ship?',
      'Judgement about risk, not a list of rules.',
      'What could go wrong with this change',
      'What you test, and what you leave',
      'How you would take it back',
    ],
  ]),
  data: make('role', 'data', [
    [
      'Tell me about a finding of yours that changed a decision.',
      'That the work ended in a decision and not in a chart.',
      'The decision somebody had to make',
      'What you looked at and what you found',
      'What was done because of it',
    ],
    [
      'Two dashboards show different numbers for the same thing. What do you do?',
      'That you go to the definition and the source.',
      'Compare what each one counts',
      'Follow one record through both',
      'Fix the definition, and tell who used it',
    ],
    [
      'How would you test whether a change to the product really worked?',
      'Careful thinking about what else could explain it.',
      'What you would measure, chosen before',
      'Who sees it and who does not, and for how long',
      'What would make you distrust the result',
    ],
    [
      'Explain a method you use to someone from sales.',
      'Plain words, without losing what is true.',
      'What question it answers',
      'One everyday comparison',
      'What it cannot tell them',
    ],
  ]),
  design: make('role', 'design', [
    [
      'Take me through one project from your portfolio.',
      'The reasons behind the design, and what you did yourself.',
      'The problem and who had it',
      'What you tried, and why you dropped it',
      'What changed for the people using it',
    ],
    [
      'How do you respond when someone senior does not like your design?',
      'That you find out what is behind the comment.',
      'What you ask them first',
      'How you separate taste from a real problem',
      'One time this happened, and what you shipped',
    ],
    [
      'How do you know that a design works?',
      'That you watch people, and do not only ask them.',
      'What people should be able to do',
      'How you watched them try',
      'What you changed after it',
    ],
    [
      'You have two days for something that needs two weeks. What do you do?',
      'What you hold on to and what you let go.',
      'The one thing that must work',
      'What you reuse, and what you leave out',
      'What you tell the team',
    ],
  ]),
  sales: make('role', 'sales', [
    [
      'Take me through a deal you won, from the first call.',
      'What you did that made the difference, in order.',
      'Who the buyer was and what hurt',
      'Where it nearly went wrong',
      'How it closed, and what it was worth',
    ],
    [
      'Tell me about a deal you lost.',
      'That you know the real reason, and it was not only the price.',
      'What you thought would happen',
      'What you missed, and when you found out',
      'What you ask earlier now',
    ],
    [
      'A buyer says it is too expensive. What do you say?',
      'That you find out what "expensive" is measured against.',
      'What you ask before you answer',
      'How you bring it back to what it saves them',
      'When you would walk away',
    ],
    [
      'It is the middle of the quarter and you are far behind. What now?',
      'Honest sums and a plan for the week.',
      'How far behind, and what is really open',
      'What you would do more of, starting Monday',
      'What you would tell your manager',
    ],
  ]),
  marketing: make('role', 'marketing', [
    [
      'Tell me about a campaign that did better than you expected.',
      'That you know why it worked.',
      'Who it was for and what you wanted them to do',
      'What you did differently',
      'What came of it, and what it cost',
    ],
    [
      'You get a small budget and one month. How do you spend it?',
      'That you test small and follow what works.',
      'What the money has to bring',
      'Two or three small tests',
      'What decides where the rest goes',
    ],
    [
      'How do you know that marketing brought the sale?',
      'Honesty about what can and cannot be known.',
      'What you can follow from start to finish',
      'What you can only estimate, and how',
      'What you decided on that basis',
    ],
  ]),
  operations: make('role', 'operations', [
    [
      'Tell me about a process you made faster or cheaper.',
      'That you went and looked, and that it stayed better.',
      'What it was like before, with a number',
      'What you changed, and who had to agree',
      'How it runs now without you',
    ],
    [
      'Three people do not turn up on your busiest day. What do you do?',
      'A clear head and an order of things.',
      'What must happen today no matter what',
      'Who you move, and who you call',
      'What you set up so that it hurts less next time',
    ],
    [
      'How do you get people to follow a new way of working?',
      'That you make it easier for them, not only stricter.',
      'Why the old way was comfortable',
      'Who you tried it with first',
      'How you knew it had stuck',
    ],
  ]),
  support: make('role', 'support', [
    [
      'Tell me about the angriest customer you dealt with.',
      'That you listened first, and then solved something.',
      'What had happened to them',
      'What you said first, and what you did',
      'How it ended, and what you passed on',
    ],
    [
      'The customer is right, but the policy says no. What do you do?',
      'Judgement, and honesty with both sides.',
      'What you can do within the policy',
      'Who you ask, and what you tell them',
      'What you say to the customer meanwhile',
    ],
    [
      'The same complaint comes in ten times in a week. What next?',
      'That you fix the cause as well as the case.',
      'What the ten have in common',
      'Who can fix it, and how you show them',
      'What you tell the ten',
    ],
  ]),
  finance: make('role', 'finance', [
    [
      'Tell me about a mistake you found in the numbers.',
      'How you check, and how you raised it.',
      'How you came across it',
      'How large it was and where it came from',
      'What was put right, and what you check since',
    ],
    [
      'Explain a cash problem to someone who runs a shop.',
      'Plain words for something complicated.',
      'The difference between a sale and money in the bank',
      'One example with round numbers',
      'What they should do this week',
    ],
    [
      'How do you close the month on time?',
      'Order, and knowing what usually goes wrong.',
      'What can be done before the last day',
      'What is always late, and how you chase it',
      'What you check before you sign it off',
    ],
  ]),
  people: make('role', 'people', [
    [
      'Tell me about a role you found hard to fill.',
      'That you changed the search when it did not work.',
      'What was asked for, and why nobody came',
      'What you changed, and who you had to convince',
      'Who joined, and how long it took',
    ],
    [
      'A manager wants to let someone go this week. What do you do?',
      'Fairness to both, and care with the facts.',
      'What you ask the manager first',
      'What was said to the person, and written down',
      'What you advise, and what you would not do',
    ],
    [
      'How do you know that people are unhappy before they resign?',
      'That you talk to people and look at what repeats.',
      'What you hear, and from whom',
      'What you look at beside that',
      'One time you acted on it',
    ],
  ]),
  legal: make('role', 'legal', [
    [
      'A sales team wants a contract signed today. What do you read first?',
      'That you know where the risk is, and can say it in a few words.',
      'The three clauses you open first, and why',
      'What you would accept, and what you would not',
      'What you tell the team, and by when',
    ],
    [
      'Explain a legal risk to somebody who is not a lawyer.',
      'Plain words, and a clear view of what to do.',
      'What could happen, in one sentence',
      'How likely it is, and what it would cost',
      'What you advise them to do',
    ],
    [
      'Tell me about a negotiation where the other side would not move.',
      'What you gave, what you kept, and why.',
      'What each side needed',
      'What you offered in its place',
      'How it was signed, or why you walked away',
    ],
  ]),
};
/** With no type of role known: what any job asks. */
const ANY_ROLE = make('role', 'any', [
  [
    'What would you do in your first month here?',
    'That you listen first, and still get something done.',
    'Who you talk to and what you find out',
    'One small thing you would finish',
    'What you would know by the end of it',
  ],
  [
    'What part of this work are you best at?',
    'One thing, with proof.',
    'Name it in a sentence',
    'One time it made the difference',
    'Where you would use it here',
  ],
  [
    'What do you find hard in this kind of work?',
    'That you know your own work well.',
    'One real thing',
    'How you deal with it',
    'What helps you',
  ],
]);

export const bankFor = (roleType: RoleType | null): BankQuestion[] => [
  ...COMMON,
  ...(roleType ? ROLE[roleType] : ANY_ROLE),
];

const EVERY = [...COMMON, ...ANY_ROLE, ...Object.values(ROLE).flat()];
export const findInBank = (key: string): BankQuestion | null =>
  EVERY.find((question) => question.key === key) ?? null;

/**
 * The order in which the kinds are asked, for each interviewer. Taken from the front for a short
 * practice, so that three questions are already a round that makes sense.
 */
export const PLAN: Record<PracticeKind, AskedKind[]> = {
  recruiter: ['intro', 'cv', 'logistics', 'company', 'tough', 'logistics', 'behaviour', 'cv'],
  hiring_manager: ['cv', 'behaviour', 'role', 'cv', 'tough', 'behaviour', 'company', 'role'],
  skills: ['role', 'cv', 'role', 'role', 'behaviour', 'role', 'company', 'cv'],
  mixed: ['intro', 'cv', 'role', 'behaviour', 'tough', 'company', 'logistics', 'behaviour'],
};
