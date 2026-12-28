import type { Option } from './types';
import { capital, openingVerb, readVerb } from './verbs';

/** Faults in the words themselves, each with the place it is at and, where a rule is sure, the mending. */

export interface Fault {
  mark?: [number, number];
  options: Option[];
}

const whole = (id: string, label: string, text: string): Option => ({ id, label, parts: [text] });

// --- slips: spacing, spelling, a small letter at the start --------------------------------

/** Misspellings seen on resumes that are never a word or a name of their own. */
const MISSPELT: Record<string, string> = {
  acheive: 'achieve',
  acheived: 'achieved',
  acheivement: 'achievement',
  achived: 'achieved',
  adress: 'address',
  analyis: 'analysis',
  assesment: 'assessment',
  buisness: 'business',
  bussiness: 'business',
  colaborated: 'collaborated',
  comunication: 'communication',
  commited: 'committed',
  coordinater: 'coordinator',
  definately: 'definitely',
  developement: 'development',
  developped: 'developed',
  enviroment: 'environment',
  experiance: 'experience',
  excelent: 'excellent',
  implemention: 'implementation',
  inventary: 'inventory',
  knowlege: 'knowledge',
  knowledgable: 'knowledgeable',
  liason: 'liaison',
  maintainance: 'maintenance',
  maintenence: 'maintenance',
  managment: 'management',
  occured: 'occurred',
  oppurtunity: 'opportunity',
  perfomance: 'performance',
  preformance: 'performance',
  proffesional: 'professional',
  profesional: 'professional',
  recieve: 'receive',
  recieved: 'received',
  recruitement: 'recruitment',
  responsibilty: 'responsibility',
  responsiblity: 'responsibility',
  responsibile: 'responsible',
  seperate: 'separate',
  succesful: 'successful',
  succesfully: 'successfully',
  successfull: 'successful',
  sucessful: 'successful',
  sucessfully: 'successfully',
  supervison: 'supervision',
  teh: 'the',
  techincal: 'technical',
  usign: 'using',
  untill: 'until',
};

export function slips(text: string, isLine: boolean): Fault | null {
  let fixed = text;
  let first: [number, number] | null = null;
  const mend = (pattern: RegExp, by: (...match: string[]) => string) => {
    const found = pattern.exec(text);
    if (!found) return;
    pattern.lastIndex = 0;
    const next = fixed.replace(pattern, by);
    if (next === fixed) return;
    fixed = next;
    const mark: [number, number] = [found.index, found.index + found[0].length];
    if (!first || mark[0] < first[0]) first = mark;
  };
  // "Excel , SQL", but not " ..." or a name such as " .NET".
  mend(/[ \t]+([,;:!?])(?=\s|$)/g, (_, sign) => sign as string);
  mend(/[ \t]+\.(?=\s|$)/g, () => '.');
  mend(/[ \t]+([,;])(?=[^\s\d,;])/g, (_, sign) => `${sign} `);
  // "SQL,Excel". Figures and one-letter pairs are left.
  mend(/([a-z]{2}|[A-Z]{2}),(?=[A-Za-z]{2})/g, (_, before) => `${before}, `);
  mend(/\(\s+/g, () => '(');
  mend(/\s+\)/g, () => ')');
  mend(/(?<!\.)\.\.(?!\.)/g, () => '.');
  mend(/,{2,}/g, () => ',');
  mend(/\b(the|and|of|to|in|for|with|a|by|on|is|was|from)\s+\1\b/gi, (_, word) => word as string);
  mend(new RegExp(`\\b(?:${Object.keys(MISSPELT).join('|')})\\b`, 'gi'), (word) => {
    const right = MISSPELT[(word as string).toLowerCase()] as string;
    return /^[A-Z]/.test(word as string) ? capital(right) : right;
  });
  if (isLine) {
    const word = /^[a-z]+(?=\s)/.exec(fixed)?.[0];
    if (word && readVerb(word)) {
      fixed = capital(fixed);
      first ??= [0, 1];
    }
  }
  if (fixed === text || !first) return null;
  return { mark: first, options: [whole('fix', 'Put it right', fixed)] };
}

// --- capitals -----------------------------------------------------------------------------

/** Short forms that stay in capitals when a line is brought down to small letters. */
const KEPT = new Set(
  'AI API APIS AWS B2B B2C BI BPO CA CAD CAT CEO CFO CI CD CMS CRM CSS CTC CTO CXO ERP ETL FMCG GCP GST HDFC HR HTML IBM ICICI IIM IIT IT ITC JS KPI KPIS KYC LIC MBA MIS ML MNC NBFC NGO NIT NLP P&L PF PHP PR QA R&D ROI SAAS SAP SBI SEM SEO SIP SLA SLAS SME SMES SOP SOPS SQL TAT TCS TDS UI UK UPI US USA UX VAT'.split(
    ' ',
  ),
);
const NAMES = new Set(
  'INDIA MUMBAI DELHI BENGALURU BANGALORE PUNE CHENNAI HYDERABAD KOLKATA NOIDA GURGAON GURUGRAM JAIPUR AHMEDABAD EXCEL PYTHON JAVA TALLY GOOGLE LINKEDIN FACEBOOK INSTAGRAM AMAZON FLIPKART MICROSOFT'.split(
    ' ',
  ),
);

export function capitals(text: string): Fault | null {
  const letters = text.replace(/[^A-Za-z]/g, '');
  const words = text.split(/\s+/).filter((word) => /[A-Za-z]{2}/.test(word));
  if (letters.length < 14 || words.length < 3) return null;
  if (letters.replace(/[^A-Z]/g, '').length / letters.length < 0.85) return null;
  const isSkillList = words.every((word) => KEPT.has(word.replace(/[^A-Z&]/g, '')));
  if (isSkillList) return null;
  const small = text.replace(/[A-Za-z][A-Za-z&'’]*/g, (word) => {
    if (KEPT.has(word)) return word;
    if (NAMES.has(word)) return capital(word.toLowerCase());
    return word.toLowerCase();
  });
  return {
    options: [
      {
        ...whole('small', 'In small letters', capital(small)),
        note: 'Check that names still start with a capital.',
      },
    ],
  };
}

// --- claims with nothing behind them --------------------------------------------------------

const EMPTY =
  /\b(?:hard[- ]?working|team[- ]?player|go[- ]?getter|self[- ]?(?:motivated|starter|driven)|results?[- ](?:oriented|driven)|goal[- ]oriented|detail[- ]oriented|highly motivated|quick learner|fast learner|think(?:ing)? out(?:side)? (?:of )?the box|out[- ]of[- ]the[- ]box thinker|excellent communication(?: skills)?|good communication(?: skills)?|strong communication skills|positive attitude|work under pressure|dynamic (?:professional|individual|person)|enthusiastic (?:professional|individual|person)|passionate (?:professional|individual|person)|proven track record|punctual|sincere|honest|leadership qualities|good listener|adaptable|flexible|multi-?tasker|smart worker)\b/i;

export function emptyClaim(text: string): [number, number] | null {
  const match = EMPTY.exec(text);
  return match ? [match.index, match.index + match[0].length] : null;
}
/** A line that says nothing else: "Hard working and a team player". */
export function isOnlyClaims(text: string): boolean {
  if (!EMPTY.test(text) || openingVerb(text) || /\d/.test(text)) return false;
  const left = text
    .replace(new RegExp(EMPTY.source, 'gi'), ' ')
    .replace(
      /\b(?:and|a|an|the|with|very|good|strong|excellent|great|skills?|person|individual|professional|ability|to|at|under|in|of|am|i|is|always)\b/gi,
      ' ',
    )
    .replace(/[^a-z\s]/gi, ' ')
    .trim();
  return left.split(/\s+/).filter(Boolean).length <= 2;
}
const SOFT =
  /^(?:hard[- ]?work(?:ing)?|team[- ]?(?:player|work)|punctual(?:ity)?|honest(?:y)?|sincer(?:e|ity)|quick learner|fast learner|positive attitude|self[- ]?(?:motivated|starter)|(?:good |excellent |strong )?communication(?: skills?)?|dedicat(?:ed|ion)|adaptab(?:le|ility)|flexib(?:le|ility)|multi-?tasking|smart work(?:ing)?|confident|confidence|good listener|time management|leadership qualities)$/i;
export const isSoftSkill = (name: string) => SOFT.test(name.trim());

const ANYONE =
  /\b(?:(?:seeking|looking for|to (?:obtain|secure|get)|in search of|aspiring to work in)\b.*\b(?:position|role|job|opportunity|opportunities|career|organi[sz]ation|company|environment)|challenging (?:position|role|career|job|opportunity|environment)|utili[sz]e my skills|enhance my skills|growth of the (?:organi[sz]ation|company)|reputed (?:organi[sz]ation|company)|to work with (?:an?|your) (?:esteemed|reputed|growing))\b/i;
/** A summary that anybody could have written. */
export function fitsAnyone(text: string): [number, number] | null {
  const wanted = ANYONE.exec(text);
  if (wanted) return [wanted.index, wanted.index + wanted[0].length];
  // Two or more empty claims and not one fact.
  const claims = [...text.matchAll(new RegExp(EMPTY.source, 'gi'))];
  const [first] = claims;
  if (!first || claims.length < 2 || /\d/.test(text)) return null;
  return [first.index, first.index + first[0].length];
}

const VAGUE =
  /^(?:professional|fresher|student|graduate|manager|engineer|executive|employee|job seeker|working professional|(?:actively )?(?:looking|searching) for .*|seeking .*|open to (?:work|opportunities).*|available .*|immediate joiner.*|hard[- ]?working .*|dynamic professional.*|experienced professional|n\/?a|none|-+)$/i;
export const isVagueHeadline = (text: string) => VAGUE.test(text.trim());

// --- what does not belong on a resume in India -----------------------------------------------

const PRIVATE: [RegExp, string][] = [
  [
    /\b(?:d\.?\s?o\.?\s?b\.?|date of birth|birth ?date)\b\s*[:\-–]?|\bborn on\b/i,
    'Your date of birth',
  ],
  [/\bage\s*[:\-–]\s*\d{2}\b/i, 'Your age'],
  [
    /\bmarital status\b|^\s*(?:un)?married\s*\.?\s*$|\bstatus\s*[:\-–]\s*(?:single|married|unmarried)\b/i,
    'Whether you are married',
  ],
  [
    /\b(?:father|mother|husband|spouse|guardian)(?:['’]?s)?\s+name\b|\b[SDW]\/o\b/i,
    'A family member’s name',
  ],
  [
    /\b(?:religion|caste|community|category)\s*[:\-–]\s*\w+|\b(?:nationality)\s*[:\-–]/i,
    'Your religion, caste or nationality',
  ],
  [/\b(?:sex|gender)\s*[:\-–]\s*(?:m|f|male|female)\b/i, 'Your gender'],
  [
    /\bpassport\s*(?:no|number|#)\b|\bpassport\s*[:\-–]\s*\S|\b[A-PR-WY]\d{7}\b(?=.*passport)/i,
    'Your passport number',
  ],
  [
    /\baadh?aa?r\s*(?:card\s*)?(?:no|number|#)\b|\baadh?aa?r\s*(?:card\s*)?[:\-–]\s*\S|(?<![\d,.])\d{4}[ -]\d{4}[ -]\d{4}(?![\d ,.-]*\d)/i,
    'Your Aadhaar number',
  ],
  [
    /\bPAN\s*(?:card\s*)?(?:no|number|#)\b|\bPAN\s*(?:card\s*)?[:\-–]\s*\S|\b[A-Z]{5}\d{4}[A-Z]\b/,
    'Your PAN',
  ],
  [
    /\bphoto(?:graph)?\s+(?:is\s+)?(?:attached|enclosed|affixed)\b|\bpassport[- ]size(?:d)? photo/i,
    'A note about your photo',
  ],
  [/\b(?:current|present|expected|last drawn)\s+(?:ctc|salary|package)\b/i, 'Your pay'],
];
const DECLARATION =
  /\b(?:i\s+)?(?:hereby|here by|solemnly)\s+(?:declare|affirm|certify)\b|\bi declare that\b|\b(?:above|given)\s+(?:mentioned\s+|furnished\s+)?(?:information|details|particulars)\s+(?:is|are)\s+(?:true|correct)\b|\breferences?\s+(?:are\s+|is\s+|will be\s+)?(?:available|provided|furnished)\s+(?:up)?on request\b/i;

export interface Taken {
  what: string;
  mark: [number, number];
  /** The words without it. Empty when nothing else was said. */
  rest: string;
}
function without(text: string, patterns: RegExp[]): string {
  const parts = text.split(/(\s*[|•·;]\s*|\s*\n+\s*|(?<=[.!?])\s+|,\s+)/);
  const kept: string[] = [];
  for (let index = 0; index < parts.length; index += 2) {
    const piece = parts[index] as string;
    if (patterns.some((pattern) => pattern.test(piece))) continue;
    if (kept.length > 0) kept.push(parts[index - 1] ?? ' ');
    kept.push(piece);
  }
  const rest = kept.join('').trim();
  // Whatever still holds it is taken out whole.
  return patterns.some((pattern) => pattern.test(rest)) ? '' : rest;
}
export function personal(text: string): Taken | null {
  const found = PRIVATE.filter(([pattern]) => pattern.test(text));
  const [first] = found;
  if (!first) return null;
  const match = first[0].exec(text) as RegExpExecArray;
  return {
    what: first[1],
    mark: [match.index, match.index + match[0].length],
    rest: without(
      text,
      PRIVATE.map(([pattern]) => pattern),
    ),
  };
}
export function declaration(text: string): Taken | null {
  const match = DECLARATION.exec(text);
  return match
    ? {
        what: 'A declaration',
        mark: [match.index, match.index + match[0].length],
        rest: without(text, [DECLARATION]),
      }
    : null;
}

const NICKNAME =
  /(?:^|[\d._-])(?:cool|sexy|hot|cute|sweet|naughty|crazy|bad|dude|lover|killer|devil|rockstar|rocking|heart|stylish|smarty|king|queen)(?:boy|girl|guy|dude|baby|prince|princess|star|heart)?(?:$|[\d._-])|(?:cool|bad|hot|cute|lover|sexy|sweet|naughty|crazy)(?:boy|girl|guy|dude|baby)|4u|loves?u|420|143$/i;
export const looksLikeNickname = (email: string) => NICKNAME.test(email.split('@')[0] ?? '');

// --- length ----------------------------------------------------------------------------------

export const LONG_WORDS = 34;
export const LONG_LETTERS = 220;
export const isLong = (text: string) =>
  text.split(/\s+/).length > LONG_WORDS || text.length > LONG_LETTERS;

/** A long line in two, at a place where one thing ends and the next begins. */
export function inTwo(text: string): [string, string] | null {
  const middle = text.length / 2;
  const breaks = [...text.matchAll(/(?:;\s+|\.\s+(?=[A-Z])|,?\s+and\s+|,\s+(?:and\s+)?)/g)]
    .map((match) => ({ at: match.index, end: match.index + match[0].length }))
    .filter(({ at, end }) => {
      const next = openingVerb(text.slice(end));
      return next?.form === 'past' && at > text.length * 0.25 && at < text.length * 0.75;
    })
    .sort((a, b) => Math.abs(a.at - middle) - Math.abs(b.at - middle));
  const [best] = breaks;
  if (!best) return null;
  const dot = /\.\s*$/.test(text) ? '.' : '';
  return [
    text
      .slice(0, best.at)
      .trim()
      .replace(/[.,;]$/, '') + dot,
    capital(text.slice(best.end).trim()),
  ];
}

/** The same words, whatever their case, spacing or full stop. */
export const plainWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%₹]+/gu, ' ')
    .trim();
