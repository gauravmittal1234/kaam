import { remember } from './remember';

/**
 * The many names one job has in India, most of all outside tech and for freshers. Matching and
 * search both go by these, so "Telecaller" finds "Tele Sales Executive". Plain word lists: two
 * names stand together only when an employer would hire the same person for either.
 */
interface Work {
  /** The kind of work, in the words of matching. */
  family: string;
  names: string[];
}

const WORK: Work[] = [
  {
    family: 'sales',
    names: [
      'telecaller',
      'tele caller',
      'telecalling executive',
      'tele calling executive',
      'telesales executive',
      'tele sales executive',
      'telesales',
      'tele sales',
      'telemarketing executive',
      'tele marketing executive',
      'calling executive',
      'inside sales executive',
      'inside sales associate',
      'inside sales representative',
    ],
  },
  {
    family: 'sales',
    names: [
      'field sales executive',
      'field sales officer',
      'field sales associate',
      'field sales representative',
      'field executive sales',
      'sales executive',
      'sales officer',
      'direct sales executive',
      'territory sales executive',
      'territory sales officer',
      'area sales executive',
      'business development executive',
      'business development associate',
      'bde',
    ],
  },
  {
    family: 'sales',
    names: [
      'relationship manager',
      'relationship officer',
      'relationship executive',
      'relationship associate',
      'client relationship manager',
      'virtual relationship manager',
      'personal banker',
      'elite banker',
      'priority banker',
      'platinum banker',
      'premier banker',
      'privilege banker',
      'banker',
      'acquisition manager',
      'premier acquisition manager',
      'vrm',
    ],
  },
  {
    family: 'customer',
    names: [
      'customer support associate',
      'customer support executive',
      'customer support representative',
      'customer support specialist',
      'customer care executive',
      'customer care associate',
      'customer care representative',
      'customer service associate',
      'customer service executive',
      'customer service representative',
      'customer relationship executive',
      'call center executive',
      'call centre executive',
      'call center agent',
      'call centre agent',
      'bpo executive',
      'voice process',
      'voice process executive',
      'non voice process',
      'chat support executive',
      'chat process',
      'customer service officer',
      'customer service advisor',
      'customer support officer',
      'contact center associate',
      'contact centre associate',
      'contact center executive',
      'contact centre executive',
      'voice associate',
      'customer assistance manager',
    ],
  },
  {
    family: 'finance',
    names: [
      'accounts executive',
      'accounts assistant',
      'accounts associate',
      'accounts officer',
      'account assistant',
      'accountant',
      'junior accountant',
      'tally operator',
      'billing executive',
    ],
  },
  {
    family: 'finance',
    names: [
      'accounts payable',
      'accounts receivable',
      'record to report',
      'procure to pay',
      'order to cash',
      'general ledger',
      'rtr',
      'r2r',
      'p2p executive',
    ],
  },
  {
    family: 'people',
    names: [
      'hr executive',
      'hr associate',
      'hr assistant',
      'hr officer',
      'hr generalist',
      'hr recruiter',
      'human resources executive',
      'human resource executive',
      'people generalist',
      'talent acquisition executive',
    ],
  },
  {
    family: 'retail',
    names: [
      'store manager',
      'assistant store manager',
      'shop manager',
      'showroom manager',
      'outlet manager',
      'retail store manager',
      'store in charge',
      'store incharge',
      'department manager',
    ],
  },
  {
    family: 'retail',
    names: [
      'sales advisor',
      'store associate',
      'store executive',
      'retail associate',
      'retail sales associate',
      'retail sales executive',
      'retail executive',
      'shop assistant',
      'fashion consultant',
      'cashier',
      'visual merchandiser',
    ],
  },
  {
    family: 'hospitality',
    names: [
      'front office executive',
      'front office associate',
      'front office assistant',
      'front desk executive',
      'front desk associate',
      'receptionist',
      'guest service associate',
      'guest service executive',
      'guest service agent',
      'guest relation executive',
      'guest relations executive',
      'gsa',
    ],
  },
  {
    family: 'hospitality',
    names: [
      'commis',
      'commi',
      'chef',
      'demi chef',
      'cook',
      'sous chef',
      'chef de partie',
      'executive chef',
    ],
  },
  {
    family: 'hospitality',
    names: [
      'steward',
      'waiter',
      'food and beverage associate',
      'f&b associate',
      'f&b executive',
      'restaurant captain',
      'banquet executive',
      'barista',
    ],
  },
  {
    family: 'hospitality',
    names: [
      'housekeeping executive',
      'housekeeping associate',
      'housekeeping supervisor',
      'housekeeping attendant',
      'room attendant',
    ],
  },
  {
    family: 'hospitality',
    names: ['duty manager', 'hotel manager', 'restaurant manager', 'f&b manager'],
  },
  {
    family: 'operations',
    names: [
      'back office executive',
      'back office associate',
      'data entry operator',
      'data entry executive',
      'mis executive',
      'process associate',
      'process executive',
      'operations executive',
      'operations associate',
      'production agent',
      'production specialist',
      'office executive',
      'office assistant',
      'admin executive',
    ],
  },
  {
    family: 'operations',
    names: [
      'warehouse executive',
      'warehouse associate',
      'warehouse supervisor',
      'warehouse manager',
      'store keeper',
      'storekeeper',
      'logistics executive',
      'dispatch executive',
      'fulfilment associate',
      'delivery executive',
      'delivery associate',
    ],
  },
  {
    family: 'engineering',
    names: [
      'graduate engineer trainee',
      'graduate engineering trainee',
      'graduate trainee engineer',
      'graduate engineer',
      'trainee engineer',
      'engineer trainee',
      'associate engineer trainee',
      'junior engineer trainee',
      'software engineer trainee',
      'trainee software engineer',
      'software trainee',
      'associate software engineer',
    ],
  },
  {
    family: 'sales',
    names: [
      'branch manager',
      'assistant branch manager',
      'branch head',
      'branch sales manager',
      'branch sales officer',
      'branch sales executive',
      'branch relationship manager',
    ],
  },
  {
    family: 'sales',
    names: [
      'loan officer',
      'home loan officer',
      'gold loan officer',
      'gold loan executive',
      'personal loan executive',
      'loan sales executive',
      'loan executive',
    ],
  },
  {
    family: 'finance',
    names: [
      'collection executive',
      'collections executive',
      'collection officer',
      'collections officer',
      'collection manager',
      'collections manager',
      'field collection executive',
      'recovery officer',
      'recovery executive',
    ],
  },
  {
    family: 'finance',
    names: [
      'credit manager',
      'credit officer',
      'credit executive',
      'credit underwriter',
      'credit processing associate',
    ],
  },
  {
    family: 'customer',
    names: [
      'teller',
      'bank teller',
      'teller officer',
      'branch service officer',
      'branch operations officer',
      'branch operations executive',
      'service delivery officer',
    ],
  },
  {
    family: 'operations',
    names: [
      'picker',
      'packer',
      'picker packer',
      'warehouse picker',
      'warehouse packer',
      'warehouse operator',
      'loader',
      'forklift operator',
      'inventory executive',
      'inventory associate',
    ],
  },
  {
    family: 'operations',
    names: ['delivery boy', 'delivery partner', 'delivery rider', 'bike rider', 'driver'],
  },
  {
    family: 'marketing',
    names: [
      'digital marketing executive',
      'digital marketing associate',
      'social media executive',
      'social media manager',
      'marketing executive',
      'marketing associate',
      'seo executive',
    ],
  },
  // Health care. Each of these needs a qualification of its own, so none stands with another.
  {
    family: 'health',
    names: [
      'nurse',
      'staff nurse',
      'nursing officer',
      'nursing staff',
      'registered nurse',
      'icu nurse',
      'ward nurse',
      'home nurse',
      'gnm nurse',
      'anm nurse',
      'nursing executive',
    ],
  },
  {
    family: 'health',
    names: ['phlebotomist', 'phlebotomy technician', 'sample collection executive'],
  },
  { family: 'health', names: ['pharmacist', 'pharmacy executive', 'pharmacy assistant'] },
  {
    family: 'health',
    names: [
      'lab technician',
      'laboratory technician',
      'medical lab technician',
      'lab technologist',
      'medical laboratory technologist',
      'dmlt',
    ],
  },
  {
    family: 'health',
    names: [
      'caregiver',
      'care giver',
      'patient care attendant',
      'patient care assistant',
      'nursing assistant',
      'nursing attendant',
      'general duty assistant',
      'home care attendant',
      'ward boy',
      'ward attendant',
    ],
  },
  {
    family: 'health',
    names: [
      'medical billing executive',
      'medical billing specialist',
      'medical biller',
      'medical billing',
      'ar caller',
    ],
  },
  { family: 'health', names: ['medical coder', 'medical coding executive', 'medical coding'] },
];

/** Every title as " like this ", so that a name is found as whole words. */
const plain = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replace(/\bfood (?:&|and) beverages?\b/g, 'food and beverage')
    .replace(/\bf ?& ?b\b/g, 'f&b')
    .replace(/[^\p{L}\p{N}&]+/gu, ' ')
    .trim()} `;

/** Said of many jobs once a word stands before them: a data steward, a people operations associate. */
const ALONE = new Set([
  'steward',
  'accountant',
  'account assistant',
  'sales executive',
  'sales officer',
  'marketing executive',
  'marketing associate',
  'operations executive',
  'operations associate',
  'office executive',
  'office assistant',
  'department manager',
  'graduate engineer',
  'driver',
  'loader',
  'packer',
  'picker',
  'banker',
  'production specialist',
  'nurse',
]);
const LEVEL = / (?:senior|sr|junior|jr|lead|assistant|deputy|trainee|fresher|i{1,3}|l?\d+)(?= )/g;

/** Longest first: "store manager" is asked for before the "manager" of another. */
const NAMES = WORK.flatMap(({ names }, group) =>
  names.map((name) => ({ name, group, words: plain(name), plural: `${plain(name).trimEnd()}s ` })),
).sort((a, b) => b.name.length - a.name.length);

const cut = (text: string) => text.split(/\s[-–—|:]\s|[,(|/]/)[0] ?? text;

function nameIn(text: string) {
  const words = plain(text);
  const bare = words.replace(LEVEL, '');
  return NAMES.find((one) =>
    ALONE.has(one.name)
      ? [words, bare].some((each) => each === one.words || each === one.plural)
      : words.includes(one.words) || words.includes(one.plural),
  );
}
const groupIn = remember((text): number | null => nameIn(text)?.group ?? null);

/** Which of the jobs above a title is, by its number. What comes before a dash or comma decides. */
const groupOf = (title: string): number | null => groupIn(cut(title)) ?? groupIn(title);

/** The kind of work, when what comes before the first dash or comma is one of the names. */
export function familyByName(title: string, isWhole = false): string | null {
  const group = isWhole ? groupIn(title) : groupIn(cut(title));
  return group === null ? null : (WORK[group]?.family ?? null);
}

/** Are these two names of one job? */
export function isSameWork(a: string, b: string): boolean {
  const group = groupOf(a);
  return group !== null && group === groupOf(b);
}

/** The same search with the job's other names in its place: "telecaller pune", "telesales pune". */
export function otherSearches(typed: string): string[] {
  const words = plain(typed);
  const asked = NAMES.find((one) => words.includes(one.words) || words.includes(one.plural));
  if (!asked) return [];
  const found = words.includes(asked.words) ? asked.words : asked.plural;
  return NAMES.filter((one) => one.group === asked.group && one !== asked).map((one) =>
    words.replace(found, one.words).trim(),
  );
}

/** Every name of the job that this title names, itself included. Empty: it is none of the above. */
export function namesOfWork(title: string): string[] {
  const group = groupOf(title);
  return group === null ? [] : (WORK[group]?.names ?? []);
}
